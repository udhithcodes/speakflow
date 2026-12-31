import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowUpDown,
  BookmarkPlus,
  Check,
  ClipboardPaste,
  Copy,
  Flag,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorCode, extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
} from '../../components/ui';
import {
  OrderedSentenceList,
  TamilVoiceButton,
  VoiceListenButton,
} from '../../components/TamilVoiceButton';
import type { UserDictionaryWord } from '../../types/api';
import {
  buildChatGptWordPrompt,
  copyTextSafely,
  readClipboardTextSafely,
} from '../../utils/promptClipboard';
import {
  isStructuredVocabularyPaste,
  parseChatGptVocabularyResponse,
} from '../../utils/vocabularyParser';

export const MyVocabularyPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const formCardRef = useRef<HTMLDivElement | null>(null);
  const highlightedCardRef = useRef<HTMLDivElement | null>(null);
  const hasScrolledHighlightRef = useRef<string | null>(null);

  const highlightParam = searchParams.get('highlight')?.trim() || '';
  const [activeHighlight, setActiveHighlight] = useState(highlightParam);

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favourites' | 'weak'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'alphabetical'>('recent');

  // Add / Import form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [importedBanner, setImportedBanner] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newMeaningEn, setNewMeaningEn] = useState('');
  const [newMeaningTa, setNewMeaningTa] = useState('');
  const [newExample, setNewExample] = useState('');
  const [newExampleTa, setNewExampleTa] = useState('');
  const [newFavourite, setNewFavourite] = useState(false);
  const [newWeakPoint, setNewWeakPoint] = useState(false);
  const [adding, setAdding] = useState(false);

  // Edit card state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWord, setEditWord] = useState('');
  const [editMeaningEn, setEditMeaningEn] = useState('');
  const [editMeaningTa, setEditMeaningTa] = useState('');
  const [editExample, setEditExample] = useState('');
  const [editExampleTa, setEditExampleTa] = useState('');
  const [editWeakPoint, setEditWeakPoint] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Manual clipboard fallback modals
  const [manualPromptModal, setManualPromptModal] = useState<{
    word: string;
    prompt: string;
  } | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const dictQuery = useQuery({
    queryKey: ['my-dictionary', filterMode, sortBy, search],
    queryFn: () =>
      speakflowApi.getMyDictionary({
        favourite_only: filterMode === 'favourites',
        weak_only: filterMode === 'weak',
        sort: sortBy,
        search: search.trim() || undefined,
      }),
  });

  const resetAddForm = () => {
    setNewWord('');
    setNewMeaningEn('');
    setNewMeaningTa('');
    setNewExample('');
    setNewExampleTa('');
    setNewFavourite(false);
    setNewWeakPoint(false);
    setImportedBanner(false);
  };

  const applyParsedToForm = (rawText: string, source: 'clipboard' | 'manual'): boolean => {
    const result = parseChatGptVocabularyResponse(rawText);
    if (!result.ok) {
      if (source === 'clipboard') {
        setPasteDraft(rawText);
        setPasteError(result.error);
        setPasteModalOpen(true);
      } else {
        setPasteError(result.error);
      }
      pushToast(result.error);
      return false;
    }

    setNewWord(result.data.word);
    setNewMeaningEn(result.data.englishMeaning);
    setNewMeaningTa(result.data.tamilMeaning);
    setNewExample(result.data.exampleSentence);
    setNewExampleTa(result.data.tamilExample);
    setImportedBanner(true);
    setShowAddForm(true);
    setPasteModalOpen(false);
    setPasteDraft('');
    setPasteError(null);
    pushToast('Vocabulary imported successfully!', 'success');
    window.setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
    return true;
  };

  const handleAddFormSmartPaste = (
    e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    allowMultiLinePlain = true
  ) => {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!pasted.trim()) return;
    const isMultiLineUnstructuredWord =
      !allowMultiLinePlain && /\r?\n/.test(pasted.trim());
    if (!isStructuredVocabularyPaste(pasted) && !isMultiLineUnstructuredWord) {
      return;
    }
    e.preventDefault();
    applyParsedToForm(pasted, 'clipboard');
  };

  const handleEditFormSmartPaste = (
    e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    allowMultiLinePlain = true
  ) => {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!pasted.trim()) return;
    const isMultiLineUnstructuredWord =
      !allowMultiLinePlain && /\r?\n/.test(pasted.trim());
    if (!isStructuredVocabularyPaste(pasted) && !isMultiLineUnstructuredWord) {
      return;
    }
    e.preventDefault();
    const result = parseChatGptVocabularyResponse(pasted);
    if (!result.ok) {
      pushToast(result.error);
      return;
    }
    setEditWord(result.data.word);
    setEditMeaningEn(result.data.englishMeaning);
    if (result.data.tamilMeaning) setEditMeaningTa(result.data.tamilMeaning);
    if (result.data.exampleSentence) setEditExample(result.data.exampleSentence);
    if (result.data.tamilExample) setEditExampleTa(result.data.tamilExample);
    pushToast('Vocabulary fields autofilled!', 'success');
  };

  const handlePasteFromChatGpt = async () => {
    const clipboardText = await readClipboardTextSafely();
    if (clipboardText === null) {
      setPasteDraft('');
      setPasteError(null);
      setPasteModalOpen(true);
      pushToast('Clipboard access unavailable. Please paste manually.');
      return;
    }
    if (!clipboardText.trim()) {
      setPasteDraft('');
      setPasteError(null);
      setPasteModalOpen(true);
      pushToast('Clipboard is empty. Paste your ChatGPT response below.');
      return;
    }
    applyParsedToForm(clipboardText, 'clipboard');
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWord.trim() || !newMeaningEn.trim()) {
      pushToast('Please enter a valid word and English meaning.');
      return;
    }
    setAdding(true);
    try {
      await speakflowApi.addMyDictionaryWord({
        word: newWord.trim(),
        meaning_english: newMeaningEn.trim(),
        meaning_tamil: newMeaningTa.trim() || undefined,
        example_sentence: newExample.trim() || undefined,
        example_tamil: newExampleTa.trim() || undefined,
        is_favourite: newFavourite,
        is_weak_point: newWeakPoint,
      });
      resetAddForm();
      setShowAddForm(false);
      pushToast('Word saved successfully!', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      if (extractErrorCode(err) === 'WORD_ALREADY_SAVED') {
        pushToast('This word already exists in your vocabulary.');
      } else {
        pushToast(extractErrorMessage(err));
      }
    } finally {
      setAdding(false);
    }
  };

  const handleToggleFavourite = async (item: UserDictionaryWord) => {
    try {
      await speakflowApi.updateMyDictionaryWord(item.id, {
        is_favourite: !item.is_favourite,
      });
      pushToast(
        !item.is_favourite ? 'Added to Favourites.' : 'Removed from Favourites.',
        'success'
      );
      await queryClient.invalidateQueries({ queryKey: ['my-dictionary'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleToggleWeakPoint = async (item: UserDictionaryWord) => {
    try {
      await speakflowApi.updateMyDictionaryWord(item.id, {
        is_weak_point: !item.is_weak_point,
      });
      pushToast(
        !item.is_weak_point ? 'Marked as a weak point for extra practice.' : 'Removed from Weak Points.',
        'success'
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const startEditing = (item: UserDictionaryWord) => {
    setEditingId(item.id);
    setEditWord(item.word);
    setEditMeaningEn(item.meaning_english || '');
    setEditMeaningTa(item.meaning_tamil || '');
    setEditExample(item.example_sentence || '');
    setEditExampleTa(item.example_tamil || '');
    setEditWeakPoint(item.is_weak_point);
  };

  const handleSaveEdit = async (wordId: string) => {
    if (!editWord.trim()) {
      pushToast('Please enter a valid word and English meaning.');
      return;
    }
    setSavingEdit(true);
    try {
      await speakflowApi.updateMyDictionaryWord(wordId, {
        word: editWord.trim(),
        meaning_english: editMeaningEn.trim(),
        meaning_tamil: editMeaningTa.trim(),
        example_sentence: editExample.trim(),
        example_tamil: editExampleTa.trim(),
        is_weak_point: editWeakPoint,
      });
      setEditingId(null);
      pushToast('Vocabulary card updated!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['my-dictionary'] });
    } catch (err) {
      if (extractErrorCode(err) === 'WORD_ALREADY_SAVED') {
        pushToast('This word already exists in your vocabulary.');
      } else {
        pushToast(extractErrorMessage(err));
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (item: UserDictionaryWord) => {
    try {
      await speakflowApi.deleteMyDictionaryWord(item.id);
      pushToast(`Deleted "${item.word}" from My Vocabulary.`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleCopyPrompt = async (word: string) => {
    const prompt = buildChatGptWordPrompt(word);
    const copied = await copyTextSafely(prompt);
    if (copied) {
      pushToast('ChatGPT prompt copied! Paste it into ChatGPT to understand the word.', 'success');
    } else {
      pushToast('Clipboard permission denied—use manual copy below.');
      setManualPromptModal({ word, prompt });
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

  const data = dictQuery.data;
  const words = data?.personal_words || [];
  const weakCurriculumWords = data?.weak_curriculum_words || [];

  useEffect(() => {
    if (highlightParam) {
      setActiveHighlight(highlightParam);
      hasScrolledHighlightRef.current = null;
    }
  }, [highlightParam]);

  useEffect(() => {
    if (!activeHighlight || dictQuery.isLoading || words.length === 0) return;
    const normalizedTarget = activeHighlight.toLowerCase();
    const matched = words.some((w) => w.word.trim().toLowerCase() === normalizedTarget);
    if (!matched) return;

    if (hasScrolledHighlightRef.current !== normalizedTarget) {
      hasScrolledHighlightRef.current = normalizedTarget;
      window.setTimeout(() => {
        highlightedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
    }

    if (highlightParam) {
      setSearchParams({}, { replace: true });
    }

    const fadeTimer = window.setTimeout(() => {
      setActiveHighlight('');
    }, 8000);
    return () => window.clearTimeout(fadeTimer);
  }, [activeHighlight, dictQuery.isLoading, highlightParam, setSearchParams, words]);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="My Vocabulary"
        subtitle="Save unfamiliar English words while learning and build your personal English vocabulary collection."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="highlight"
              onClick={() => void handlePasteFromChatGpt()}
            >
              <ClipboardPaste className="h-4 w-4" />
              Paste from ChatGPT
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                if (showAddForm) {
                  setShowAddForm(false);
                } else {
                  setImportedBanner(false);
                  setShowAddForm(true);
                }
              }}
            >
              {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showAddForm ? 'Close' : 'Add New Word'}
            </Button>
          </div>
        }
      />

      {/* Tip Banner */}
      <Card
        tone="espresso"
        className="border-mocha/60 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-steel-blue border border-sky-blue/60 text-sky-blue">
            <BookmarkPlus className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-ice-white">
              Highlight any word in your lessons or import straight from ChatGPT
            </p>
            <p className="text-xs font-medium text-ice-white/85">
              Select a word to click <strong className="text-sky-blue">Save to Vocabulary</strong>,
              copy its prompt for ChatGPT, then click{' '}
              <strong className="text-sky-blue">Paste from ChatGPT</strong> to auto-fill every
              field.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="sky">{data?.total_personal ?? 0} saved words</Badge>
          <Badge tone="steel">{data?.total_favourites ?? 0} favourites</Badge>
        </div>
      </Card>

      {/* Collapsible Add / Import Form */}
      {showAddForm && (
        <div ref={formCardRef}>
          <Card tone="ice" className="space-y-4 border-mocha/55">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-espresso">Save a New Word to My Vocabulary</h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handlePasteFromChatGpt()}
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-steel-blue" />
                Fill from ChatGPT Clipboard
              </Button>
            </div>

            {importedBanner && (
              <div className="flex items-center gap-2 rounded-xl border border-steel-blue bg-sky-blue/25 px-3 py-2 text-xs font-bold text-espresso">
                <Sparkles className="h-4 w-4 text-steel-blue shrink-0" />
                <span>
                  Imported from ChatGPT — review or edit any field below, then click Save Word.
                </span>
              </div>
            )}

            <form onSubmit={handleAddWord} noValidate className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-espresso">
                      Word <span className="text-steel-blue">*</span>
                    </label>
                    <VoiceListenButton
                      itemId="add-form-en-word"
                      language="en"
                      text={newWord}
                    />
                  </div>
                  <input
                    type="text"
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    onPaste={(e) => handleAddFormSmartPaste(e, false)}
                    placeholder="e.g. Highlight (or paste WORD=... block)"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    English Meaning <span className="text-steel-blue">*</span>
                  </label>
                  <input
                    type="text"
                    value={newMeaningEn}
                    onChange={(e) => setNewMeaningEn(e.target.value)}
                    onPaste={(e) => handleAddFormSmartPaste(e, true)}
                    placeholder="Simple and clear English meaning"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-espresso">
                      Tamil Meaning (Optional)
                    </label>
                    <TamilVoiceButton itemId="add-form-ta-meaning" text={newMeaningTa} />
                  </div>
                  <input
                    type="text"
                    value={newMeaningTa}
                    onChange={(e) => setNewMeaningTa(e.target.value)}
                    onPaste={(e) => handleAddFormSmartPaste(e, true)}
                    placeholder="Simple Tamil meaning"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-espresso">
                      Example Sentence (Optional)
                    </label>
                    <VoiceListenButton
                      itemId="add-form-en-example"
                      language="en"
                      orderedSentences
                      text={newExample}
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={newExample}
                    onChange={(e) => setNewExample(e.target.value)}
                    onPaste={(e) => handleAddFormSmartPaste(e, true)}
                    placeholder="1. First example sentence.&#10;2. Second example sentence."
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-espresso">
                    Tamil Example (Optional)
                  </label>
                  <TamilVoiceButton
                    itemId="add-form-ta-example"
                    orderedSentences
                    text={newExampleTa}
                  />
                </div>
                <textarea
                  rows={2}
                  value={newExampleTa}
                  onChange={(e) => setNewExampleTa(e.target.value)}
                  onPaste={(e) => handleAddFormSmartPaste(e, true)}
                  placeholder="1. முதல் தமிழ் எடுத்துக்காட்டு.&#10;2. இரண்டாவது தமிழ் எடுத்துக்காட்டு."
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-espresso cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFavourite}
                    onChange={(e) => setNewFavourite(e.target.checked)}
                    className="h-4 w-4 accent-steel-blue"
                  />
                  Add to Favourites
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-espresso cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newWeakPoint}
                    onChange={(e) => setNewWeakPoint(e.target.checked)}
                    className="h-4 w-4 accent-steel-blue"
                  />
                  Mark as Weak Point
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" loading={adding}>
                  Save Word
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    resetAddForm();
                    setShowAddForm(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Search, Filter, & Sort Controls */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-steel-blue" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by English word, English meaning, or Tamil meaning..."
              className="w-full rounded-xl border border-mocha bg-ice-white pl-10 pr-4 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Words' },
                { id: 'favourites', label: 'Favourites' },
                { id: 'weak', label: 'Weak Points' },
              ] as const
            ).map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={() => setFilterMode(f.id)}
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors ${filterMode === f.id
                  ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                  : 'border-mocha/70 bg-ice-white text-espresso hover:border-steel-blue'
                  }`}
              >
                {f.label}
              </button>
            ))}

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-mocha bg-ice-white px-3 py-1.5">
              <ArrowUpDown className="h-3.5 w-3.5 text-steel-blue" />
              <select
                aria-label="Sort vocabulary words"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'recent' | 'alphabetical')}
                className="bg-transparent text-xs font-bold text-espresso focus:outline-none cursor-pointer"
              >
                <option value="recent">Recently Added</option>
                <option value="alphabetical">Alphabetical (A–Z)</option>
              </select>
            </div>
          </div>
        </div>
      </Card>

      {/* Vocabulary Cards Grid */}
      {dictQuery.isLoading ? (
        <LoadingState compact label="Loading your saved vocabulary..." />
      ) : words.length === 0 && !(filterMode === 'weak' && weakCurriculumWords.length > 0) ? (
        <Card tone="ice" className="p-8 text-center space-y-3 border-mocha/55">
          <p className="text-base font-bold text-espresso">No saved vocabulary words found</p>
          <p className="text-sm font-medium text-steel-blue">
            Select any English word in a lesson, click &ldquo;Add New Word&rdquo;, or import a
            ChatGPT reply using &ldquo;Paste from ChatGPT&rdquo;.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {words.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {words.map((item) => {
                const isEditing = editingId === item.id;
                const isHighlighted =
                  Boolean(activeHighlight) &&
                  item.word.trim().toLowerCase() === activeHighlight.toLowerCase();
                return (
                  <div
                    key={item.id}
                    ref={isHighlighted ? highlightedCardRef : undefined}
                    className="h-full"
                  >
                    <Card
                      tone="ice"
                      className={`h-full flex flex-col justify-between space-y-4 transition-all ${
                        isHighlighted
                          ? 'border-2 border-steel-blue bg-sky-blue/20 shadow-soft'
                          : 'border-mocha/55 hover:border-steel-blue'
                      }`}
                    >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div>
                          <label className="mb-1 block text-xs font-bold text-espresso">Word</label>
                          <input
                            type="text"
                            value={editWord}
                            onChange={(e) => setEditWord(e.target.value)}
                            onPaste={(e) => handleEditFormSmartPaste(e, false)}
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-sm font-bold text-espresso focus:border-steel-blue focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-espresso">
                            English Meaning
                          </label>
                          <input
                            type="text"
                            value={editMeaningEn}
                            onChange={(e) => setEditMeaningEn(e.target.value)}
                            onPaste={(e) => handleEditFormSmartPaste(e, true)}
                            placeholder="Simple English meaning"
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                          />
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-espresso">
                              Tamil Meaning (Optional)
                            </label>
                            <TamilVoiceButton
                              itemId={`edit-ta-meaning-${item.id}`}
                              text={editMeaningTa}
                            />
                          </div>
                          <input
                            type="text"
                            value={editMeaningTa}
                            onChange={(e) => setEditMeaningTa(e.target.value)}
                            onPaste={(e) => handleEditFormSmartPaste(e, true)}
                            placeholder="Tamil meaning"
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                          />
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-espresso">
                              Example Sentence (Optional)
                            </label>
                            <VoiceListenButton
                              itemId={`edit-en-example-${item.id}`}
                              language="en"
                              orderedSentences
                              text={editExample}
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={editExample}
                            onChange={(e) => setEditExample(e.target.value)}
                            onPaste={(e) => handleEditFormSmartPaste(e, true)}
                            placeholder="Example sentence"
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                          />
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-espresso">
                              Tamil Example (Optional)
                            </label>
                            <TamilVoiceButton
                              itemId={`edit-ta-example-${item.id}`}
                              orderedSentences
                              text={editExampleTa}
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={editExampleTa}
                            onChange={(e) => setEditExampleTa(e.target.value)}
                            onPaste={(e) => handleEditFormSmartPaste(e, true)}
                            placeholder="Tamil example sentence"
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                          />
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-espresso cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editWeakPoint}
                            onChange={(e) => setEditWeakPoint(e.target.checked)}
                            className="h-4 w-4 accent-steel-blue"
                          />
                          Mark as Weak Point
                        </label>
                        <div className="flex gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            loading={savingEdit}
                            onClick={() => void handleSaveEdit(item.id)}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-extrabold text-espresso break-words">
                                  {item.word}
                                </h2>
                                {isHighlighted && <Badge tone="steel">Saved Word</Badge>}
                                {item.is_weak_point && <Badge tone="sky">Weak Point</Badge>}
                              </div>
                              <p className="text-xs font-semibold text-steel-blue">
                                Saved on {formatDate(item.created_at)}
                              </p>
                            </div>
                            <VoiceListenButton
                              itemId={`card-en-word-${item.id}`}
                              language="en"
                              text={item.word}
                              label="Listen"
                            />
                          </div>

                          {item.meaning_english ? (
                            <p className="text-sm font-semibold text-espresso">
                              {item.meaning_english}
                            </p>
                          ) : (
                            <p className="text-xs font-medium text-steel-blue">
                              Meaning not added yet. Click Copy Prompt below to ask ChatGPT, or
                              click Edit to add it.
                            </p>
                          )}

                          {item.meaning_tamil && (
                            <div className="rounded-xl border border-mocha/40 bg-ice-white p-3 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-steel-blue">
                                  Tamil Meaning
                                </span>
                                <TamilVoiceButton
                                  itemId={`card-ta-meaning-${item.id}`}
                                  text={item.meaning_tamil}
                                  label="Listen"
                                />
                              </div>
                              <p className="text-xs font-semibold text-espresso leading-relaxed">
                                {item.meaning_tamil}
                              </p>
                            </div>
                          )}

                          {item.example_sentence && (
                            <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-steel-blue">
                                  Example Sentence
                                </span>
                                <VoiceListenButton
                                  itemId={`card-en-example-${item.id}`}
                                  language="en"
                                  orderedSentences
                                  text={item.example_sentence}
                                  label="Listen"
                                />
                              </div>
                              <OrderedSentenceList text={item.example_sentence} />
                            </div>
                          )}

                          {item.example_tamil && (
                            <div className="rounded-xl border border-mocha/40 bg-ice-white p-3 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-steel-blue">
                                  Tamil Example
                                </span>
                                <TamilVoiceButton
                                  itemId={`card-ta-example-${item.id}`}
                                  orderedSentences
                                  text={item.example_tamil}
                                  label="Listen"
                                />
                              </div>
                              <OrderedSentenceList text={item.example_tamil} />
                            </div>
                          )}
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-mocha/35">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant={item.is_favourite ? 'highlight' : 'outline'}
                              onClick={() => void handleToggleFavourite(item)}
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${item.is_favourite ? 'fill-espresso' : ''
                                  }`}
                              />
                              {item.is_favourite ? 'Favourited' : 'Favourite'}
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant={item.is_weak_point ? 'highlight' : 'outline'}
                              onClick={() => void handleToggleWeakPoint(item)}
                            >
                              <Flag className="h-3.5 w-3.5" />
                              {item.is_weak_point ? 'Weak Point' : 'Mark Weak'}
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startEditing(item)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleDelete(item)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </Button>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            className="w-full"
                            onClick={() => void handleCopyPrompt(item.word)}
                          >
                            <Copy className="h-3.5 w-3.5 text-sky-blue" />
                            Copy Prompt
                          </Button>
                        </div>
                      </>
                    )}
                    </Card>
                  </div>
                );
              })}
            </div>
          )}

          {filterMode === 'weak' && weakCurriculumWords.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-base font-bold text-espresso">Course Weak Point Words</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {weakCurriculumWords.map((w) => (
                  <Card key={w.id} tone="ice" className="space-y-3 border-mocha/55">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-extrabold text-espresso">{w.word}</h3>
                        <Badge tone="sky">Course Weak Point</Badge>
                      </div>
                      <VoiceListenButton
                        itemId={`course-en-${w.id}`}
                        language="en"
                        text={w.word}
                      />
                    </div>
                    <p className="text-sm font-semibold text-espresso">{w.meaning_english}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mocha/40 bg-ice-white p-2.5">
                      <span className="text-xs font-semibold text-steel-blue">
                        {w.meaning_tamil}
                      </span>
                      <TamilVoiceButton itemId={`course-ta-${w.id}`} text={w.meaning_tamil} />
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Manual Paste Fallback Modal for "Paste from ChatGPT" */}
      {pasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/75 p-4">
          <Card tone="ice" className="max-w-xl w-full space-y-4 border-mocha shadow-soft">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClipboardPaste className="h-5 w-5 text-steel-blue" />
                <h3 className="text-lg font-bold text-espresso">Paste from ChatGPT</h3>
              </div>
              <button
                type="button"
                aria-label="Close paste modal"
                onClick={() => {
                  setPasteModalOpen(false);
                  setPasteError(null);
                }}
                className="text-espresso hover:text-steel-blue cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs font-medium text-steel-blue">
              Paste your ChatGPT vocabulary content here.
            </p>

            {pasteError && (
              <div className="flex items-center gap-2 rounded-xl border border-steel-blue bg-sky-blue/25 px-3 py-2 text-xs font-bold text-espresso">
                <AlertCircle className="h-4 w-4 text-steel-blue shrink-0" />
                <span>{pasteError}</span>
              </div>
            )}

            <textarea
              rows={9}
              value={pasteDraft}
              onChange={(e) => {
                setPasteDraft(e.target.value);
                if (pasteError) setPasteError(null);
              }}
              placeholder={
                'WORD=Highlight\nENGLISH_MEANING=To make something stand out or attract attention.\nTAMIL_MEANING=முக்கியத்துவம் கொடுத்து காட்டுதல்.\nEXAMPLE_SENTENCE=Please highlight the important points in the document.\nTAMIL_EXAMPLE=ஆவணத்தில் உள்ள முக்கியமான குறிப்புகளைத் தெளிவாகக் காட்டுங்கள்.'
              }
              className="w-full rounded-xl border border-mocha bg-ice-white p-3 text-xs font-medium text-espresso focus:border-steel-blue focus:outline-none"
            />

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPasteModalOpen(false);
                  setPasteError(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => {
                  applyParsedToForm(pasteDraft, 'manual');
                }}
              >
                Parse and Autofill
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Manual Copy Fallback Modal when Browser Blocks Clipboard */}
      {manualPromptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/75 p-4">
          <Card tone="ice" className="max-w-lg w-full space-y-4 border-mocha shadow-soft">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-espresso">
                Copy Prompt for “{manualPromptModal.word}”
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setManualPromptModal(null)}
                className="text-espresso hover:text-steel-blue cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs font-medium text-steel-blue">
              Select all text below and copy it, then paste into ChatGPT, Gemini, or any AI tool:
            </p>
            <textarea
              readOnly
              rows={11}
              value={manualPromptModal.prompt}
              onFocus={(e) => e.target.select()}
              className="w-full rounded-xl border border-mocha bg-ice-white p-3 text-xs font-medium text-espresso"
            />
            <div className="flex justify-end">
              <Button size="sm" variant="primary" onClick={() => setManualPromptModal(null)}>
                Done
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
