import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Copy,
  Languages,
  Mic,
  Plus,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  ConfidenceSelector,
  LoadingState,
  PageHeader,
  ProgressBar,
  SpeakAloudButton,
} from '../../components/ui';
import {
  OrderedSentenceList,
  TamilVoiceButton,
  VoiceListenButton,
} from '../../components/TamilVoiceButton';
import { buildChatGptWordPrompt, copyTextSafely } from '../../utils/promptClipboard';
import {
  isStructuredVocabularyPaste,
  parseChatGptVocabularyResponse,
} from '../../utils/vocabularyParser';

type ActiveTab = 'daily' | 'mydict' | 'tamilquiz' | 'library';

export const VocabularyPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const initialTab = (params.get('tab') as ActiveTab) || 'daily';
  const [tab, setTab] = useState<ActiveTab>(initialTab);
  const { auth } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const showTamil = auth?.profile.preferred_explanation_language === 'tamil';

  // Tab 1: Daily 15 Speaking Words state
  const [selectedDay, setSelectedDay] = useState<number | undefined>(undefined);

  // Tab 2: My Dictionary & Weak Points state
  const [dictSearch, setDictSearch] = useState('');
  const [weakOnly, setWeakOnly] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newPos, setNewPos] = useState('phrase');
  const [newMeaningEn, setNewMeaningEn] = useState('');
  const [newMeaningTa, setNewMeaningTa] = useState('');
  const [newExample, setNewExample] = useState('');
  const [newExampleTa, setNewExampleTa] = useState('');
  const [newNote, setNewNote] = useState('');
  const [markAsWeak, setMarkAsWeak] = useState(true);
  const [addingWord, setAddingWord] = useState(false);

  // Weak-Point Practice Drill
  const [drillMode, setDrillMode] = useState(false);
  const [drillIndex, setDrillIndex] = useState(0);
  const [drillRevealed, setDrillRevealed] = useState(false);

  // Tab 3: English -> Tamil Quiz state
  const [quizDay, setQuizDay] = useState<number>(1);
  const [tamilAnswers, setTamilAnswers] = useState<Record<string, string>>({});
  const [tamilConfidences, setTamilConfidences] = useState<Record<string, number>>({});
  const [tamilResult, setTamilResult] = useState<{
    score: number;
    correct_count: number;
    total_questions: number;
    average_confidence?: number | null;
    results: Array<{
      question_id: string;
      english_sentence: string;
      selected_tamil: string;
      correct_tamil: string;
      is_correct: boolean;
      confidence?: number | null;
    }>;
  } | null>(null);

  // Tab 4: Library filter
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');

  const dailyWordsQuery = useQuery({
    queryKey: ['daily-words', selectedDay],
    queryFn: () => speakflowApi.getDailyWords(selectedDay),
  });

  const myDictQuery = useQuery({
    queryKey: ['my-dictionary', weakOnly, dictSearch],
    queryFn: () =>
      speakflowApi.getMyDictionary({
        weak_only: weakOnly,
        search: dictSearch.trim() || undefined,
      }),
  });

  const translationQuizQuery = useQuery({
    queryKey: ['translation-quiz', quizDay],
    queryFn: () => speakflowApi.getTranslationQuiz(quizDay),
  });

  const vocabQuery = useQuery({
    queryKey: ['vocabulary', difficulty, search],
    queryFn: () =>
      speakflowApi.listVocabulary({
        difficulty: difficulty || undefined,
        search: search.trim() || undefined,
      }),
  });

  const switchTab = (next: ActiveTab) => {
    setTab(next);
    setParams({ tab: next });
  };

  const handleVocabUpdate = async (
    id: string,
    payload: {
      mastery_status?: 'learning' | 'practiced' | 'mastered';
      is_weak_point?: boolean;
      spoken_practiced?: boolean;
    },
    toastMsg: string
  ) => {
    try {
      await speakflowApi.reviewVocabulary(id, payload);
      pushToast(toastMsg, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['daily-words'] }),
        queryClient.invalidateQueries({ queryKey: ['vocabulary'] }),
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleDictSmartPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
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
    setNewWord(result.data.word);
    setNewMeaningEn(result.data.englishMeaning);
    setNewMeaningTa(result.data.tamilMeaning);
    setNewExample(result.data.exampleSentence);
    setNewExampleTa(result.data.tamilExample);
    pushToast('Vocabulary fields autofilled!', 'success');
  };

  const handleAddMyWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWord.trim() || !newMeaningEn.trim()) {
      pushToast('Please enter a valid word and English meaning.');
      return;
    }
    setAddingWord(true);
    try {
      await speakflowApi.addMyDictionaryWord({
        word: newWord.trim(),
        part_of_speech: newPos,
        meaning_english: newMeaningEn.trim(),
        meaning_tamil: newMeaningTa.trim() || undefined,
        example_sentence: newExample.trim() || undefined,
        example_tamil: newExampleTa.trim() || undefined,
        personal_note: newNote.trim() || undefined,
        is_weak_point: markAsWeak,
      });
      setNewWord('');
      setNewMeaningEn('');
      setNewMeaningTa('');
      setNewExample('');
      setNewExampleTa('');
      setNewNote('');
      pushToast('Word saved successfully!', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setAddingWord(false);
    }
  };

  const handlePracticeCustomWord = async (
    wordId: string,
    payload: {
      is_weak_point?: boolean;
      mastery_status?: 'learning' | 'practiced' | 'mastered';
      practiced_now?: boolean;
    },
    msg: string
  ) => {
    try {
      await speakflowApi.updateMyDictionaryWord(wordId, payload);
      pushToast(msg, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleDeleteCustomWord = async (wordId: string) => {
    try {
      await speakflowApi.deleteMyDictionaryWord(wordId);
      pushToast('Removed from My Dictionary.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['my-dictionary'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleTranslationSubmit = async () => {
    const qs = translationQuizQuery.data || [];
    const answeredIds = Object.keys(tamilAnswers);
    if (answeredIds.length === 0) {
      pushToast('Please choose answers first.');
      return;
    }
    if (answeredIds.some((qid) => !tamilConfidences[qid])) {
      pushToast('Please rate how confident you are for every answered question.');
      return;
    }
    try {
      const answers = qs
        .filter((q) => tamilAnswers[q.id])
        .map((q) => ({
          question_id: q.id,
          selected_tamil: tamilAnswers[q.id],
          confidence: tamilConfidences[q.id],
        }));
      const res = await speakflowApi.submitTranslationQuiz({
        day_number: quizDay,
        answers,
      });
      setTamilResult(res);
      pushToast(`English → Tamil Score: ${res.score}% (+15 XP)`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  // Unified weak-point drill queue (personal weak words + curriculum weak words)
  const weakDrillDeck = useMemo(() => {
    const data = myDictQuery.data;
    if (!data) return [];
    const personal = data.personal_words
      .filter((w) => w.is_weak_point)
      .map((w) => ({
        kind: 'personal' as const,
        id: w.id,
        word: w.word,
        pos: w.part_of_speech,
        meaningEn: w.meaning_english,
        meaningTa: w.meaning_tamil || '',
        example: w.example_sentence || '',
        note: w.personal_note || '',
        count: w.practice_count,
      }));
    const curr = data.weak_curriculum_words.map((w) => ({
      kind: 'curriculum' as const,
      id: w.id,
      word: w.word,
      pos: w.part_of_speech,
      meaningEn: w.meaning_english,
      meaningTa: w.meaning_tamil,
      example: w.example_sentence,
      note: w.weak_note || '',
      count: w.spoken_count,
    }));
    return [...personal, ...curr].sort((a, b) => a.count - b.count);
  }, [myDictQuery.data]);

  const activeDrillItem = weakDrillDeck[drillIndex % Math.max(1, weakDrillDeck.length)];
  const dailyData = dailyWordsQuery.data;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Vocabulary, 15 Daily Words & My Dictionary"
        subtitle="Speak 15 new words every day, save tough words into My Dictionary for frequent weak-point drills, and practice English → Tamil match."
      />

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'daily', label: '15 Daily Words', icon: Mic },
            {
              id: 'mydict',
              label: `My Dict & Weak Points (${myDictQuery.data?.total_weak_points ?? 0})`,
              icon: BookmarkPlus,
            },
            { id: 'tamilquiz', label: 'English → Tamil Match', icon: Languages },
            { id: 'library', label: 'Full Vocabulary', icon: BookOpen },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => switchTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold cursor-pointer transition-all ${active
                ? 'border-steel-blue bg-steel-blue text-ice-white shadow-card'
                : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TODAY'S 15 DAILY WORDS TO SPEAK */}
      {tab === 'daily' && (
        <div className="space-y-5">
          {dailyWordsQuery.isLoading || !dailyData ? (
            <LoadingState label="Loading today's 15 speaking words..." />
          ) : (
            <>
              <Card tone="espresso" className="space-y-4 border-mocha/60">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Badge tone="sky">
                      Day {dailyData.day_number} • {dailyData.total_words} Daily Words
                    </Badge>
                    <h2 className="mt-2 text-xl font-bold text-ice-white">
                      {dailyData.lesson_title}
                    </h2>
                    <p className="text-xs font-medium text-ice-white/85">
                      Listen to each word, speak it aloud in the example sentence, and track all 15
                      daily words.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-sky-blue">
                      Choose Day
                    </label>
                    <select
                      value={dailyData.day_number}
                      onChange={(e) => setSelectedDay(Number(e.target.value))}
                      className="rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs font-bold text-espresso focus:border-steel-blue focus:outline-none"
                    >
                      {Array.from({ length: 60 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          Day {d} (15 Words)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <ProgressBar
                  value={(dailyData.spoken_today_count / Math.max(1, dailyData.total_words)) * 100}
                  label={`${dailyData.spoken_today_count} of ${dailyData.total_words} words spoken aloud`}
                  surface="dark"
                  tone="sky"
                />
              </Card>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {dailyData.words.map((item, idx) => (
                  <Card
                    key={item.id}
                    tone="ice"
                    className="space-y-3 border-mocha/55 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-bold text-steel-blue">
                            Word {idx + 1} of {dailyData.total_words}
                          </span>
                          <h3 className="text-lg font-extrabold text-espresso">{item.word}</h3>
                          <p className="text-xs font-semibold text-steel-blue">
                            {item.part_of_speech} {item.phonetic ? `• ${item.phonetic}` : ''}
                          </p>
                        </div>
                        <SpeakAloudButton text={`${item.word}. ${item.example_sentence}`} />
                      </div>

                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-espresso">
                          {item.meaning_english}
                        </p>
                        <p className="text-xs font-semibold text-steel-blue">{item.meaning_tamil}</p>
                      </div>

                      <p className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3 text-xs font-medium text-espresso">
                        “{item.example_sentence}”
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-mocha/30">
                      <Button
                        type="button"
                        size="sm"
                        variant={item.spoken_count > 0 ? 'primary' : 'secondary'}
                        onClick={() =>
                          void handleVocabUpdate(
                            item.id,
                            { spoken_practiced: true },
                            `Spoke "${item.word}" aloud! +3 XP`
                          )
                        }
                      >
                        <Mic className="h-3.5 w-3.5" />
                        {item.spoken_count > 0
                          ? `Spoke (${item.spoken_count}x)`
                          : 'Spoke This Aloud'}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant={item.is_weak_point ? 'highlight' : 'outline'}
                        onClick={() =>
                          void handleVocabUpdate(
                            item.id,
                            { is_weak_point: !item.is_weak_point },
                            item.is_weak_point
                              ? 'Removed from Weak Points.'
                              : 'Added to My Dict Weak Points!'
                          )
                        }
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        {item.is_weak_point ? 'Weak Point' : '+ Weak'}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: MY DICTIONARY & WEAK POINTS PRACTICE */}
      {tab === 'mydict' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Add Word Form */}
            <Card tone="ice" className="lg:col-span-5 space-y-4 border-mocha/55">
              <div className="flex items-center gap-2">
                <Plus className="h-5 w-5 text-steel-blue" />
                <h2 className="text-lg font-bold text-espresso">Add New Word to My Dict</h2>
              </div>
              <form onSubmit={handleAddMyWord} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-espresso">
                      Word or Phrase *
                    </label>
                    <input
                      type="text"
                      required
                      value={newWord}
                      onChange={(e) => setNewWord(e.target.value)}
                      onPaste={(e) => handleDictSmartPaste(e, false)}
                      placeholder="e.g. postpone, catch up"
                      className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-espresso">Type</label>
                    <select
                      value={newPos}
                      onChange={(e) => setNewPos(e.target.value)}
                      className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                    >
                      <option value="phrase">Phrase</option>
                      <option value="verb">Verb</option>
                      <option value="noun">Noun</option>
                      <option value="adjective">Adjective</option>
                      <option value="adverb">Adverb</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    English Meaning *
                  </label>
                  <input
                    type="text"
                    required
                    value={newMeaningEn}
                    onChange={(e) => setNewMeaningEn(e.target.value)}
                    onPaste={(e) => handleDictSmartPaste(e, true)}
                    placeholder="What it means in plain English"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    Tamil Meaning (Optional)
                  </label>
                  <input
                    type="text"
                    value={newMeaningTa}
                    onChange={(e) => setNewMeaningTa(e.target.value)}
                    onPaste={(e) => handleDictSmartPaste(e, true)}
                    placeholder="Optional Tamil meaning for reference"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    Example Sentence
                  </label>
                  <input
                    type="text"
                    value={newExample}
                    onChange={(e) => setNewExample(e.target.value)}
                    onPaste={(e) => handleDictSmartPaste(e, true)}
                    placeholder="Use the word in your own real-life sentence"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    Tamil Example (Optional)
                  </label>
                  <input
                    type="text"
                    value={newExampleTa}
                    onChange={(e) => setNewExampleTa(e.target.value)}
                    onPaste={(e) => handleDictSmartPaste(e, true)}
                    placeholder="Optional Tamil example sentence"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    Weak-Point Note / Tip
                  </label>
                  <input
                    type="text"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Why do I forget or mispronounce this word?"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-espresso cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markAsWeak}
                    onChange={(e) => setMarkAsWeak(e.target.checked)}
                    className="h-4 w-4 accent-steel-blue"
                  />
                  Mark as Weak Point for frequent drill queue
                </label>

                <Button type="submit" variant="primary" loading={addingWord} className="w-full">
                  <Plus className="h-4 w-4" />
                  Save to My Dictionary
                </Button>
              </form>
            </Card>

            {/* Weak Points Frequent Practice Flashcard Deck */}
            <Card
              tone="espresso"
              className="lg:col-span-7 space-y-5 border-mocha/60 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Repeat className="h-5 w-5 text-sky-blue" />
                    <h2 className="text-lg font-bold text-ice-white">Frequent Weak-Point Practice</h2>
                  </div>
                  <Badge tone="sky">{weakDrillDeck.length} weak words queued</Badge>
                </div>
                <p className="text-xs font-medium text-ice-white/85">
                  Words you added or flagged as weak points appear here sorted by fewest repetitions
                  so you drill them daily until comfortable.
                </p>

                {weakDrillDeck.length === 0 ? (
                  <div className="rounded-xl border border-mocha/50 bg-steel-blue/25 p-5 text-sm font-semibold text-ice-white">
                    Add your first weak word on the left—or tap &ldquo;+ Weak&rdquo; on any daily
                    vocabulary card—to build your custom drill deck!
                  </div>
                ) : !drillMode ? (
                  <div className="rounded-xl border border-mocha/50 bg-steel-blue/25 p-6 space-y-3">
                    <p className="text-sm font-bold text-ice-white">
                      Next up: <span className="text-sky-blue">{weakDrillDeck[0].word}</span>
                    </p>
                    <p className="text-xs text-ice-white/85">
                      Drill through {weakDrillDeck.length} saved weak words, listen aloud, say each
                      sentence out loud, and log practice!
                    </p>
                    <Button
                      type="button"
                      variant="highlight"
                      onClick={() => {
                        setDrillMode(true);
                        setDrillIndex(0);
                        setDrillRevealed(false);
                      }}
                    >
                      <Repeat className="h-4 w-4" />
                      Start Frequent Practice Session
                    </Button>
                  </div>
                ) : (
                  activeDrillItem && (
                    <div className="rounded-xl border border-sky-blue bg-steel-blue/25 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <Badge tone="sky">
                          Card {(drillIndex % weakDrillDeck.length) + 1} / {weakDrillDeck.length}
                        </Badge>
                        <span className="text-xs font-bold text-sky-blue">
                          Practiced {activeDrillItem.count}x
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-2xl font-extrabold text-ice-white">
                            {activeDrillItem.word}
                          </p>
                          <p className="text-xs font-semibold text-sky-blue">
                            {activeDrillItem.pos}
                          </p>
                        </div>
                        <SpeakAloudButton
                          text={
                            activeDrillItem.example
                              ? `${activeDrillItem.word}. ${activeDrillItem.example}`
                              : activeDrillItem.word
                          }
                        />
                      </div>

                      {drillRevealed ? (
                        <div className="space-y-2 rounded-xl border border-sky-blue/50 bg-espresso p-3 text-sm text-ice-white">
                          <p className="font-bold">{activeDrillItem.meaningEn}</p>
                          {activeDrillItem.meaningTa && (
                            <p className="text-xs text-sky-blue">{activeDrillItem.meaningTa}</p>
                          )}
                          {activeDrillItem.example && (
                            <p className="text-xs italic text-ice-white/85">
                              “{activeDrillItem.example}”
                            </p>
                          )}
                          {activeDrillItem.note && (
                            <p className="text-xs text-ice-white/80">Note: {activeDrillItem.note}</p>
                          )}
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outlineDark"
                          onClick={() => setDrillRevealed(true)}
                        >
                          Show Meaning &amp; Example
                        </Button>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="highlight"
                          onClick={() => {
                            if (activeDrillItem.kind === 'personal') {
                              void handlePracticeCustomWord(
                                activeDrillItem.id,
                                { practiced_now: true },
                                `Logged practice for "${activeDrillItem.word}" (+3 XP)`
                              );
                            } else {
                              void handleVocabUpdate(
                                activeDrillItem.id,
                                { spoken_practiced: true },
                                `Logged practice for "${activeDrillItem.word}" (+3 XP)`
                              );
                            }
                            setDrillIndex((i) => i + 1);
                            setDrillRevealed(false);
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Practiced Aloud (+1)
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            if (activeDrillItem.kind === 'personal') {
                              void handlePracticeCustomWord(
                                activeDrillItem.id,
                                { is_weak_point: false, mastery_status: 'mastered' },
                                `Marked "${activeDrillItem.word}" as Mastered!`
                              );
                            } else {
                              void handleVocabUpdate(
                                activeDrillItem.id,
                                { is_weak_point: false, mastery_status: 'mastered' },
                                `Marked "${activeDrillItem.word}" as Mastered!`
                              );
                            }
                            setDrillRevealed(false);
                          }}
                        >
                          Mark Conquered
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outlineDark"
                          onClick={() => {
                            setDrillIndex((i) => i + 1);
                            setDrillRevealed(false);
                          }}
                        >
                          Next Word
                        </Button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </Card>
          </div>

          {/* Search & List Personal Words */}
          <Card tone="ice" className="space-y-4 border-mocha/55">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-bold text-espresso">Saved Vocabulary Words</h2>
                <Link to="/my-vocabulary">
                  <Button size="sm" variant="secondary">
                    Open Full My Vocabulary Page
                  </Button>
                </Link>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-espresso cursor-pointer">
                  <input
                    type="checkbox"
                    checked={weakOnly}
                    onChange={(e) => setWeakOnly(e.target.checked)}
                    className="h-4 w-4 accent-steel-blue"
                  />
                  Weak points only
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-steel-blue" />
                  <input
                    type="text"
                    value={dictSearch}
                    onChange={(e) => setDictSearch(e.target.value)}
                    placeholder="Filter My Dict..."
                    className="rounded-xl border border-mocha bg-ice-white pl-9 pr-3 py-1.5 text-xs font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {myDictQuery.isLoading ? (
              <LoadingState compact label="Loading My Dictionary..." />
            ) : (myDictQuery.data?.personal_words || []).length === 0 &&
              (myDictQuery.data?.weak_curriculum_words || []).length === 0 ? (
              <p className="text-sm font-medium text-steel-blue">
                No personal or weak-point words saved yet.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {(myDictQuery.data?.personal_words || []).map((w) => (
                  <Card key={w.id} tone="ice" className="space-y-2.5 border-mocha/55 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold text-espresso">{w.word}</h3>
                        <span className="text-xs font-semibold text-steel-blue">
                          {w.part_of_speech} • practiced {w.practice_count}x
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {w.is_weak_point && <Badge tone="sky">Weak Point</Badge>}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDeleteCustomWord(w.id)}
                          aria-label="Delete word"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <p className="text-sm font-semibold text-espresso">{w.meaning_english}</p>
                    {w.meaning_tamil && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mocha/40 bg-ice-white px-2.5 py-2">
                        <span className="text-xs font-semibold text-steel-blue">
                          {w.meaning_tamil}
                        </span>
                        <TamilVoiceButton
                          itemId={`vocab-tab-ta-meaning-${w.id}`}
                          text={w.meaning_tamil}
                        />
                      </div>
                    )}
                    {w.example_sentence && (
                      <div className="rounded-xl bg-sky-blue/25 border border-sky-blue p-2.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-steel-blue">
                            Example Sentence
                          </span>
                          <VoiceListenButton
                            itemId={`vocab-tab-en-example-${w.id}`}
                            language="en"
                            orderedSentences
                            text={w.example_sentence}
                          />
                        </div>
                        <OrderedSentenceList text={w.example_sentence} />
                      </div>
                    )}
                    {w.example_tamil && (
                      <div className="rounded-xl border border-mocha/40 bg-ice-white px-2.5 py-2 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-steel-blue">
                            Tamil Example
                          </span>
                          <TamilVoiceButton
                            itemId={`vocab-tab-ta-example-${w.id}`}
                            orderedSentences
                            text={w.example_tamil}
                          />
                        </div>
                        <OrderedSentenceList text={w.example_tamil} />
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <VoiceListenButton
                        itemId={`vocab-tab-en-word-${w.id}`}
                        language="en"
                        text={w.word}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          void handlePracticeCustomWord(
                            w.id,
                            { practiced_now: true },
                            `Practiced "${w.word}"! +3 XP`
                          )
                        }
                      >
                        Practice (+1)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void handlePracticeCustomWord(
                            w.id,
                            { is_weak_point: !w.is_weak_point },
                            w.is_weak_point ? 'Removed weak-point flag.' : 'Marked as weak point.'
                          )
                        }
                      >
                        {w.is_weak_point ? 'Clear Weak' : 'Flag Weak'}
                      </Button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        void copyTextSafely(buildChatGptWordPrompt(w.word)).then((ok) => {
                          if (ok) {
                            pushToast(
                              'ChatGPT prompt copied! Paste it into ChatGPT to understand the word.',
                              'success'
                            );
                          } else {
                            pushToast(
                              'Clipboard permission blocked—open My Vocabulary to copy manually.'
                            );
                          }
                        });
                      }}
                    >
                      <Copy className="h-3.5 w-3.5 text-steel-blue" />
                      Copy Prompt
                    </Button>
                  </Card>
                ))}

                {(myDictQuery.data?.weak_curriculum_words || []).map((w) => (
                  <Card key={w.id} tone="ice" className="space-y-2.5 border-mocha/55 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold text-espresso">{w.word}</h3>
                        <span className="text-xs font-semibold text-steel-blue">
                          Course Word • spoke {w.spoken_count}x
                        </span>
                      </div>
                      <Badge tone="sky">Curriculum Weak Point</Badge>
                    </div>
                    <p className="text-sm font-semibold text-espresso">{w.meaning_english}</p>
                    <p className="text-xs font-semibold text-steel-blue">{w.meaning_tamil}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <SpeakAloudButton text={`${w.word}. ${w.example_sentence}`} />
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          void handleVocabUpdate(
                            w.id,
                            { spoken_practiced: true },
                            `Practiced "${w.word}" aloud!`
                          )
                        }
                      >
                        Spoke Again
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void handleVocabUpdate(
                            w.id,
                            { is_weak_point: false },
                            'Removed from Weak Points.'
                          )
                        }
                      >
                        Clear Weak
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: ENGLISH -> TAMIL CHOOSE THE BEST ANSWER */}
      {tab === 'tamilquiz' && (
        <div className="space-y-5">
          <Card
            tone="espresso"
            className="flex flex-wrap items-center justify-between gap-3 border-mocha/60"
          >
            <div>
              <h2 className="text-lg font-bold text-ice-white">
                English → Tamil: Choose the Best Sentence
              </h2>
              <p className="text-xs font-medium text-sky-blue">
                Read or listen to the English sentence, choose the accurate Tamil translation, and
                rate your answer confidence.
              </p>
            </div>
            <select
              value={quizDay}
              onChange={(e) => {
                setQuizDay(Number(e.target.value));
                setTamilAnswers({});
                setTamilConfidences({});
                setTamilResult(null);
              }}
              className="rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs font-bold text-espresso focus:border-steel-blue focus:outline-none"
            >
              {Array.from({ length: 60 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  Day {d} Sentences
                </option>
              ))}
            </select>
          </Card>

          {translationQuizQuery.isLoading ? (
            <LoadingState compact label="Preparing English → Tamil questions..." />
          ) : (
            <div className="space-y-4">
              {(translationQuizQuery.data || []).map((q, idx) => (
                <Card key={q.id} tone="ice" className="space-y-3 border-mocha/55">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-espresso">
                      {idx + 1}. “{q.english_sentence}”
                    </p>
                    <SpeakAloudButton text={q.english_sentence} />
                  </div>
                  <div className="space-y-1.5">
                    {q.options.map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        onClick={() => setTamilAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                        className={`w-full rounded-xl border px-4 py-2.5 text-left text-xs font-semibold cursor-pointer ${tamilAnswers[q.id] === opt
                          ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                          : 'border-mocha/60 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                          }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <ConfidenceSelector
                    value={tamilConfidences[q.id]}
                    showTamil={showTamil}
                    onChange={(lvl) =>
                      setTamilConfidences((prev) => ({ ...prev, [q.id]: lvl }))
                    }
                  />
                </Card>
              ))}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="primary" onClick={() => void handleTranslationSubmit()}>
                  <CheckCircle2 className="h-4 w-4" />
                  Submit Tamil Match Answers
                </Button>
                {tamilResult && (
                  <Badge tone="sky">
                    Score: {tamilResult.score}% ({tamilResult.correct_count}/
                    {tamilResult.total_questions})
                  </Badge>
                )}
              </div>

              {tamilResult && tamilResult.results.length > 0 && (
                <Card tone="sky" className="space-y-2 border-sky-blue text-xs text-espresso">
                  {tamilResult.results.map((r, i) => (
                    <p key={r.question_id}>
                      <strong className="text-steel-blue">#{i + 1}:</strong>{' '}
                      {r.is_correct
                        ? 'Correct match!'
                        : `Best Tamil answer: "${r.correct_tamil}"`}
                      {r.confidence ? ` • Confidence: ${r.confidence}/5` : ''}
                    </p>
                  ))}
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FULL VOCABULARY LIBRARY */}
      {tab === 'library' && (
        <div className="space-y-4">
          <Card
            tone="ice"
            className="flex flex-col gap-3 sm:flex-row sm:items-center border-mocha/55"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-steel-blue" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search words or expressions..."
                className="w-full rounded-xl border border-mocha bg-ice-white pl-10 pr-4 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
              />
            </div>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="rounded-xl border border-mocha bg-ice-white px-4 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
            >
              <option value="">All Levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </Card>

          {vocabQuery.isLoading ? (
            <LoadingState compact label="Loading vocabulary cards..." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {(vocabQuery.data || []).map((item) => (
                <Card key={item.id} tone="ice" className="space-y-3 border-mocha/55">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-steel-blue" />
                        <h3 className="text-lg font-extrabold text-espresso">{item.word}</h3>
                      </div>
                      <p className="text-xs font-semibold text-steel-blue">
                        {item.part_of_speech} {item.phonetic ? `• ${item.phonetic}` : ''}
                      </p>
                    </div>
                    <Badge tone={item.mastery_status === 'mastered' ? 'sky' : 'steel'}>
                      {item.mastery_status}
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-espresso">{item.meaning_english}</p>
                    <p className="text-xs font-semibold text-steel-blue">{item.meaning_tamil}</p>
                  </div>

                  <p className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3 text-xs font-medium text-espresso">
                    Example: “{item.example_sentence}”
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <SpeakAloudButton text={`${item.word}. ${item.example_sentence}`} />
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={item.is_weak_point ? 'highlight' : 'outline'}
                        onClick={() =>
                          void handleVocabUpdate(
                            item.id,
                            { is_weak_point: !item.is_weak_point },
                            item.is_weak_point ? 'Cleared weak flag.' : 'Added to Weak Points!'
                          )
                        }
                      >
                        {item.is_weak_point ? 'Weak Point' : '+ Weak'}
                      </Button>
                      {(['learning', 'practiced', 'mastered'] as const).map((st) => (
                        <Button
                          key={st}
                          type="button"
                          size="sm"
                          variant={item.mastery_status === st ? 'primary' : 'outline'}
                          onClick={() =>
                            void handleVocabUpdate(
                              item.id,
                              { mastery_status: st },
                              `Marked as ${st}`
                            )
                          }
                        >
                          {st}
                        </Button>
                      ))}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
