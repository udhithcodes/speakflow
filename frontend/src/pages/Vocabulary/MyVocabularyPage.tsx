import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpDown,
  BookmarkPlus,
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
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
  SpeakAloudButton,
} from '../../components/ui';
import type { UserDictionaryWord } from '../../types/api';
import { buildChatGptWordPrompt, copyTextSafely } from '../../utils/promptClipboard';

export const MyVocabularyPage: React.FC = () => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favourites' | 'weak'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'alphabetical'>('recent');

  // Add form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newMeaningEn, setNewMeaningEn] = useState('');
  const [newMeaningTa, setNewMeaningTa] = useState('');
  const [newExample, setNewExample] = useState('');
  const [newFavourite, setNewFavourite] = useState(false);
  const [adding, setAdding] = useState(false);

  // Edit card state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWord, setEditWord] = useState('');
  const [editMeaningEn, setEditMeaningEn] = useState('');
  const [editMeaningTa, setEditMeaningTa] = useState('');
  const [editExample, setEditExample] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Graceful clipboard fallback modal if permission denied
  const [manualPromptModal, setManualPromptModal] = useState<{
    word: string;
    prompt: string;
  } | null>(null);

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

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWord.trim()) return;
    setAdding(true);
    try {
      await speakflowApi.addMyDictionaryWord({
        word: newWord.trim(),
        meaning_english: newMeaningEn.trim() || undefined,
        meaning_tamil: newMeaningTa.trim() || undefined,
        example_sentence: newExample.trim() || undefined,
        is_favourite: newFavourite,
        is_weak_point: false,
      });
      setNewWord('');
      setNewMeaningEn('');
      setNewMeaningTa('');
      setNewExample('');
      setNewFavourite(false);
      setShowAddForm(false);
      pushToast('Word saved successfully!', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      if (extractErrorCode(err) === 'WORD_ALREADY_SAVED') {
        pushToast(`"${newWord.trim()}" is already saved in My Vocabulary.`);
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

  const startEditing = (item: UserDictionaryWord) => {
    setEditingId(item.id);
    setEditWord(item.word);
    setEditMeaningEn(item.meaning_english || '');
    setEditMeaningTa(item.meaning_tamil || '');
    setEditExample(item.example_sentence || '');
  };

  const handleSaveEdit = async (wordId: string) => {
    if (!editWord.trim()) {
      pushToast('Word cannot be empty.');
      return;
    }
    setSavingEdit(true);
    try {
      await speakflowApi.updateMyDictionaryWord(wordId, {
        word: editWord.trim(),
        meaning_english: editMeaningEn.trim(),
        meaning_tamil: editMeaningTa.trim(),
        example_sentence: editExample.trim(),
      });
      setEditingId(null);
      pushToast('Vocabulary card updated!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['my-dictionary'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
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
      pushToast('Prompt copied! Paste it into ChatGPT to understand this word.', 'success');
    } else {
      pushToast('Clipboard access is blocked here—use manual copy below.');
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

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="My Vocabulary"
        subtitle="Select any unfamiliar English word while reading SpeakFlow to save it here, then copy a ready-to-use ChatGPT prompt anytime."
        action={
          <Button type="button" variant="primary" onClick={() => setShowAddForm((v) => !v)}>
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAddForm ? 'Close' : 'Add New Word'}
          </Button>
        }
      />

      {/* Tip Banner */}
      <Card tone="espresso" className="border-mocha/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-steel-blue border border-sky-blue/60 text-sky-blue">
            <BookmarkPlus className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-ice-white">
              Highlight any word in your lessons or reading pages
            </p>
            <p className="text-xs font-medium text-ice-white/85">
              Select a word with your mouse or finger and tap{' '}
              <strong className="text-sky-blue">Save to Vocabulary</strong> to save it here
              instantly.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="sky">{data?.total_personal ?? 0} saved words</Badge>
          <Badge tone="steel">{data?.total_favourites ?? 0} favourites</Badge>
        </div>
      </Card>

      {/* Collapsible Add Form */}
      {showAddForm && (
        <Card tone="ice" className="space-y-4 border-mocha/55">
          <h2 className="text-lg font-bold text-espresso">Save a New Word to My Vocabulary</h2>
          <form onSubmit={handleAddWord} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">
                  English Word or Phrase *
                </label>
                <input
                  type="text"
                  required
                  value={newWord}
                  onChange={(e) => setNewWord(e.target.value)}
                  placeholder="e.g. Improve"
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">
                  English Meaning (Optional)
                </label>
                <input
                  type="text"
                  value={newMeaningEn}
                  onChange={(e) => setNewMeaningEn(e.target.value)}
                  placeholder="Leave blank if you want to ask ChatGPT first"
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">
                  Tamil Meaning (Optional)
                </label>
                <input
                  type="text"
                  value={newMeaningTa}
                  onChange={(e) => setNewMeaningTa(e.target.value)}
                  placeholder="Optional Tamil meaning for reference"
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">
                  Example Sentence (Optional)
                </label>
                <input
                  type="text"
                  value={newExample}
                  onChange={(e) => setNewExample(e.target.value)}
                  placeholder="e.g. Daily practice helps improve my English."
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-espresso cursor-pointer">
              <input
                type="checkbox"
                checked={newFavourite}
                onChange={(e) => setNewFavourite(e.target.checked)}
                className="h-4 w-4 accent-steel-blue"
              />
              Add to Favourites
            </label>

            <div className="flex gap-2">
              <Button type="submit" variant="primary" loading={adding}>
                Save Word
              </Button>
              <Button type="button" variant="secondary" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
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
              placeholder="Search your saved words or meanings..."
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
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors ${
                  filterMode === f.id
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
      ) : words.length === 0 ? (
        <Card tone="ice" className="p-8 text-center space-y-3 border-mocha/55">
          <p className="text-base font-bold text-espresso">No saved vocabulary words found</p>
          <p className="text-sm font-medium text-steel-blue">
            Select any English word in a lesson or click &ldquo;Add New Word&rdquo; above to start
            building your personal dictionary.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {words.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <Card
                key={item.id}
                tone="ice"
                className="flex flex-col justify-between space-y-4 border-mocha/55 hover:border-steel-blue transition-all"
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-espresso">Word</label>
                      <input
                        type="text"
                        value={editWord}
                        onChange={(e) => setEditWord(e.target.value)}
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
                        placeholder="Simple English meaning"
                        className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-espresso">
                        Tamil Meaning (Optional)
                      </label>
                      <input
                        type="text"
                        value={editMeaningTa}
                        onChange={(e) => setEditMeaningTa(e.target.value)}
                        placeholder="Tamil meaning"
                        className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-espresso">
                        Example Sentence (Optional)
                      </label>
                      <input
                        type="text"
                        value={editExample}
                        onChange={(e) => setEditExample(e.target.value)}
                        placeholder="Example sentence"
                        className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                      />
                    </div>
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
                        <div className="min-w-0">
                          <h2 className="text-xl font-extrabold text-espresso break-words">
                            {item.word}
                          </h2>
                          <p className="mt-0.5 text-xs font-semibold text-steel-blue">
                            Saved on {formatDate(item.created_at)}
                          </p>
                        </div>
                        <SpeakAloudButton
                          text={
                            item.example_sentence
                              ? `${item.word}. ${item.example_sentence}`
                              : item.word
                          }
                        />
                      </div>

                      {item.meaning_english ? (
                        <p className="text-sm font-semibold text-espresso">
                          {item.meaning_english}
                        </p>
                      ) : (
                        <p className="text-xs font-medium text-steel-blue">
                          Meaning not added yet. Click Copy Prompt below to ask ChatGPT, or click
                          Edit to add it.
                        </p>
                      )}

                      {item.meaning_tamil && (
                        <p className="text-xs font-semibold text-steel-blue">
                          Tamil meaning: {item.meaning_tamil}
                        </p>
                      )}

                      {item.example_sentence && (
                        <p className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3 text-xs font-medium text-espresso">
                          “{item.example_sentence}”
                        </p>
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
                            className={`h-3.5 w-3.5 ${
                              item.is_favourite ? 'fill-espresso' : ''
                            }`}
                          />
                          {item.is_favourite ? 'Favourited' : 'Favourite'}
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
            );
          })}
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
              rows={10}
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
