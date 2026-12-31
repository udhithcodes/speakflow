import React, { useCallback, useEffect, useState } from 'react';
import { BookmarkPlus, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '../contexts/ToastContext';
import { extractErrorCode, extractErrorMessage, speakflowApi } from '../services/api';

interface SelectionState {
  word: string;
  top: number;
  left: number;
  placeBelow: boolean;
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

    const placeBelow = rect.top < 76;
    const rawTop = placeBelow ? rect.bottom + 10 : rect.top - 52;
    const center = rect.left + rect.width / 2;
    const clampedLeft = Math.max(12, Math.min(window.innerWidth - 260, center - 120));

    setSelection({
      word: clean,
      top: Math.max(10, Math.min(window.innerHeight - 60, rawTop)),
      left: clampedLeft,
      placeBelow,
    });
  }, [containerRef]);

  useEffect(() => {
    let touchTimer: number | null = null;

    const handleMouseUp = () => {
      window.setTimeout(inspectSelection, 10);
    };

    const handleSelectionChange = () => {
      if (touchTimer) window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => {
        inspectSelection();
      }, 220);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(null);
    };

    const handleScroll = () => {
      setSelection(null);
    };

    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (touchTimer) window.clearTimeout(touchTimer);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [inspectSelection]);

  const handleSave = async () => {
    if (!selection || saving) return;
    setSaving(true);
    const wordToSave = selection.word;
    try {
      await speakflowApi.addMyDictionaryWord({
        word: wordToSave,
        is_favourite: false,
        is_weak_point: false,
      });
      pushToast('Word saved successfully!', 'success');
      window.getSelection()?.removeAllRanges();
      setSelection(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      const code = extractErrorCode(err);
      if (code === 'WORD_ALREADY_SAVED') {
        pushToast(`"${wordToSave}" is already saved in My Vocabulary.`);
      } else {
        pushToast(extractErrorMessage(err));
      }
      window.getSelection()?.removeAllRanges();
      setSelection(null);
    } finally {
      setSaving(false);
    }
  };

  if (!selection) return null;

  return (
    <div
      data-no-word-saver="true"
      style={{ top: `${selection.top}px`, left: `${selection.left}px` }}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 flex items-center gap-2 rounded-xl border border-sky-blue bg-espresso px-3 py-2 text-ice-white shadow-soft animate-fade-in"
    >
      <span className="max-w-28 truncate text-xs font-extrabold text-sky-blue">
        “{selection.word}”
      </span>
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-blue px-3 py-1.5 text-xs font-bold text-espresso hover:bg-steel-blue hover:text-ice-white transition-colors cursor-pointer disabled:opacity-50"
      >
        <BookmarkPlus className="h-3.5 w-3.5" />
        {saving ? 'Saving...' : 'Save to Vocabulary'}
      </button>
      <button
        type="button"
        aria-label="Close selection menu"
        onClick={() => setSelection(null)}
        className="rounded-lg p-1 text-ice-white/75 hover:text-sky-blue cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
