import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Loader2, Square, Volume2, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '../contexts/ToastContext';
import { extractErrorCode, extractErrorMessage, speakflowApi } from '../services/api';
import {
  speakflowAudioManager,
  type SpeechPlaybackSnapshot,
} from '../utils/tamilAudioPlayer';

const POPUP_AUDIO_ID = 'word-selection-saver-pronounce';

interface SelectionState {
  word: string;
  top: number;
  left: number;
  placeBelow: boolean;
  mobileBottomDock: boolean;
}

const SKIP_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'BUTTON']);

function cleanSelectedWord(raw: string): string | null {
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  const cleaned = collapsed.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, '');
  if (!cleaned || cleaned.length > 50) return null;
  if (!/[A-Za-z]/.test(cleaned)) return null;
  // Ignore non-Latin / punctuation-heavy selections or large multi-sentence blocks
  if (/[^\u0020-\u007E\u2018\u2019\u201C\u201D]/.test(cleaned)) return null;
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 3) return null;
  return cleaned;
}

function isInsideSkippedElement(node: Node | null): boolean {
  let curr: Node | null = node;
  while (curr) {
    if (curr instanceof HTMLElement) {
      if (SKIP_TAGS.has(curr.tagName)) return true;
      if (curr.isContentEditable) return true;
      if (curr.dataset.noWordSaver === 'true') return true;
    }
    curr = curr.parentNode;
  }
  return false;
}

export const WordSelectionSaver: React.FC<{
  containerRef: React.RefObject<HTMLElement | null>;
}> = ({ containerRef }) => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [saving, setSaving] = useState(false);
  const [audioSnap, setAudioSnap] = useState<SpeechPlaybackSnapshot>(() =>
    speakflowAudioManager.getSnapshot()
  );
  const interactingWithPopupRef = useRef(false);

  useEffect(() => {
    const unsub = speakflowAudioManager.subscribe(setAudioSnap);
    return () => {
      unsub();
      speakflowAudioManager.stop(POPUP_AUDIO_ID);
    };
  }, []);

  const inspectSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelection(null);
      return;
    }
    const container = containerRef.current;
    if (!container) {
      setSelection(null);
      return;
    }
    if (!container.contains(sel.anchorNode) || !container.contains(sel.focusNode)) {
      setSelection(null);
      return;
    }
    if (isInsideSkippedElement(sel.anchorNode) || isInsideSkippedElement(sel.focusNode)) {
      setSelection(null);
      return;
    }

    const clean = cleanSelectedWord(sel.toString());
    if (!clean) {
      setSelection(null);
      return;
    }

    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelection(null);
      return;
    }

    const mobileBottomDock = window.innerWidth < 768;
    const placeBelow = rect.top < 76;
    const rawTop = placeBelow ? rect.bottom + 10 : rect.top - 52;
    const center = rect.left + rect.width / 2;
    const estimatedWidth = Math.min(340, window.innerWidth - 24);
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - estimatedWidth - 12, center - estimatedWidth / 2)
    );

    setSelection({
      word: clean,
      top: Math.max(10, Math.min(window.innerHeight - 60, rawTop)),
      left: clampedLeft,
      placeBelow,
      mobileBottomDock,
    });
    speakflowAudioManager.prefetch(clean, { language: 'en', speed: 'normal' });
  }, [containerRef]);

  useEffect(() => {
    let touchTimer: number | null = null;
    let interactGuardTimer: number | null = null;

    const handleMouseUp = (e: MouseEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('[data-no-word-saver="true"]')) {
        return;
      }
      window.setTimeout(inspectSelection, 10);
    };

    const handleSelectionChange = () => {
      if (interactingWithPopupRef.current) return;
      if (touchTimer) window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => {
        if (!interactingWithPopupRef.current) {
          inspectSelection();
        }
      }, 220);
    };

    const handlePointerDownOutside = (e: PointerEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('[data-no-word-saver="true"]')) {
        interactingWithPopupRef.current = true;
        if (interactGuardTimer) window.clearTimeout(interactGuardTimer);
        interactGuardTimer = window.setTimeout(() => {
          interactingWithPopupRef.current = false;
        }, 450);
      } else {
        interactingWithPopupRef.current = false;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        speakflowAudioManager.stop(POPUP_AUDIO_ID);
        setSelection(null);
      }
    };

    const handleScroll = () => {
      setSelection(null);
    };

    document.addEventListener('pointerdown', handlePointerDownOutside, true);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (touchTimer) window.clearTimeout(touchTimer);
      if (interactGuardTimer) window.clearTimeout(interactGuardTimer);
      document.removeEventListener('pointerdown', handlePointerDownOutside, true);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [inspectSelection]);

  const isPopupAudioActive = audioSnap.activeItemId === POPUP_AUDIO_ID;
  const isAudioLoading = isPopupAudioActive && audioSnap.status === 'loading';
  const isAudioPlaying =
    isPopupAudioActive && (audioSnap.status === 'playing' || audioSnap.status === 'paused');

  const handlePronounce = () => {
    if (!selection) return;
    if (isAudioLoading || isAudioPlaying) {
      speakflowAudioManager.stop(POPUP_AUDIO_ID);
      return;
    }
    void speakflowAudioManager.play(POPUP_AUDIO_ID, selection.word, {
      language: 'en',
      speed: 'normal',
      forceRestart: true,
      onError: (msg) => pushToast(msg),
    });
  };

  const handleSave = async () => {
    if (!selection || saving) return;
    setSaving(true);
    const wordToSave = selection.word;
    const targetUrl = `/my-vocabulary?highlight=${encodeURIComponent(wordToSave)}`;
    speakflowAudioManager.stop(POPUP_AUDIO_ID);

    // Open synchronously inside the click gesture so desktop/mobile browsers don't block the new tab
    let vocabTab: Window | null = null;
    try {
      vocabTab = window.open('', '_blank');
      if (vocabTab) {
        try {
          vocabTab.document.title = 'Opening My Vocabulary...';
        } catch {
          // Ignore document title fallback errors
        }
      }
    } catch {
      vocabTab = null;
    }

    let shouldOpenTab = false;
    try {
      await speakflowApi.addMyDictionaryWord({
        word: wordToSave,
        is_favourite: false,
        is_weak_point: false,
      });
      pushToast('Word saved successfully!', 'success');
      shouldOpenTab = true;
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      const code = extractErrorCode(err);
      if (code === 'WORD_ALREADY_SAVED') {
        pushToast(`"${wordToSave}" is already saved in My Vocabulary.`);
        shouldOpenTab = true;
      } else {
        pushToast(extractErrorMessage(err));
      }
    } finally {
      window.getSelection()?.removeAllRanges();
      setSelection(null);
      setSaving(false);
    }

    if (shouldOpenTab) {
      if (vocabTab && !vocabTab.closed) {
        vocabTab.opener = null;
        vocabTab.location.replace(targetUrl);
      } else {
        pushToast(`"${wordToSave}" is ready in My Vocabulary.`, 'success', {
          label: 'Open My Vocabulary',
          href: targetUrl,
        });
      }
    } else if (vocabTab && !vocabTab.closed) {
      vocabTab.close();
    }
  };

  if (!selection) return null;

  return (
    <div
      data-no-word-saver="true"
      style={
        selection.mobileBottomDock
          ? undefined
          : { top: `${selection.top}px`, left: `${selection.left}px` }
      }
      onMouseDown={(e) => e.preventDefault()}
      className={
        selection.mobileBottomDock
          ? 'fixed bottom-20 left-3 right-3 mx-auto w-fit max-w-[calc(100vw-24px)] z-50 flex items-center gap-2 rounded-2xl border border-sky-blue bg-espresso px-3 py-2 text-ice-white shadow-soft animate-fade-in'
          : 'fixed z-50 flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-xl border border-sky-blue bg-espresso px-3 py-2 text-ice-white shadow-soft animate-fade-in'
      }
    >
      <span className="max-w-24 sm:max-w-28 truncate text-xs font-extrabold text-sky-blue">
        “{selection.word}”
      </span>
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="inline-flex min-h-[36px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-sky-blue px-3 py-1.5 text-xs font-bold text-espresso hover:bg-steel-blue hover:text-ice-white transition-colors cursor-pointer disabled:opacity-50"
      >
        <BookmarkPlus className="h-3.5 w-3.5" />
        {saving ? 'Saving...' : 'Save to Vocabulary'}
      </button>
      <button
        type="button"
        aria-label={
          isAudioLoading || isAudioPlaying
            ? `Stop pronouncing ${selection.word}`
            : `Listen to pronunciation of ${selection.word}`
        }
        title={isAudioPlaying ? 'Stop pronunciation' : `Listen to "${selection.word}"`}
        onClick={handlePronounce}
        className={`inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border p-2 transition-colors cursor-pointer ${
          isAudioLoading || isAudioPlaying
            ? 'border-sky-blue bg-steel-blue text-ice-white'
            : 'border-mocha/60 bg-ice-white/10 text-sky-blue hover:bg-sky-blue hover:text-espresso'
        }`}
      >
        {isAudioLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : isAudioPlaying ? (
          <Square className="h-4 w-4" />
        ) : (
          <Volume2 className="h-4 w-4" />
        )}
      </button>
      <button
        type="button"
        aria-label="Close selection menu"
        onClick={() => {
          speakflowAudioManager.stop(POPUP_AUDIO_ID);
          setSelection(null);
        }}
        className="inline-flex min-h-[36px] min-w-[32px] shrink-0 items-center justify-center rounded-lg p-1.5 text-ice-white/75 hover:text-sky-blue cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
