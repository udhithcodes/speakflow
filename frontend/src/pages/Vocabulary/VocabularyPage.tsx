import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Search } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
  SpeakAloudButton,
} from '../../components/ui';

export const VocabularyPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<string>('');
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const vocabQuery = useQuery({
    queryKey: ['vocabulary', difficulty, search],
    queryFn: () =>
      speakflowApi.listVocabulary({
        difficulty: difficulty || undefined,
        search: search.trim() || undefined,
      }),
  });

  const handleStatusChange = async (id: string, status: 'learning' | 'practiced' | 'mastered') => {
    try {
      await speakflowApi.reviewVocabulary(id, status);
      pushToast(`Marked as ${status}`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['vocabulary'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Vocabulary Practice"
        subtitle="Practical phrases and everyday words with Tamil meanings and spoken examples."
      />

      <Card tone="midnight" className="flex flex-col gap-3 sm:flex-row sm:items-center border-soft-mauve">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-soft-mauve" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search words or expressions..."
            className="w-full rounded-xl border border-soft-mauve bg-ivory pl-10 pr-4 py-2 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
          />
        </div>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="rounded-xl border border-soft-mauve bg-ivory px-4 py-2 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
        >
          <option value="">All Levels</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
      </Card>

      {vocabQuery.isLoading ? (
        <LoadingState label="Loading vocabulary cards..." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {(vocabQuery.data || []).map((item) => (
            <Card key={item.id} tone="ivory" className="space-y-3 border-soft-mauve">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-royal-plum" />
                    <h2 className="text-lg font-extrabold text-royal-plum">{item.word}</h2>
                  </div>
                  <p className="text-xs font-semibold text-soft-mauve">
                    {item.part_of_speech} {item.phonetic ? `• ${item.phonetic}` : ''}
                  </p>
                </div>
                <Badge tone={item.mastery_status === 'mastered' ? 'blush' : 'plum'}>
                  {item.mastery_status}
                </Badge>
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold text-deep-night">{item.meaning_english}</p>
                <p className="text-xs font-semibold text-soft-mauve">{item.meaning_tamil}</p>
              </div>

              <p className="rounded-xl border border-soft-mauve bg-midnight p-3 text-xs font-medium text-ivory">
                Example: “{item.example_sentence}”
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <SpeakAloudButton text={`${item.word}. ${item.example_sentence}`} />
                <div className="flex gap-1.5">
                  {(['learning', 'practiced', 'mastered'] as const).map((st) => (
                    <Button
                      key={st}
                      type="button"
                      size="sm"
                      variant={item.mastery_status === st ? 'primary' : 'outline'}
                      onClick={() => void handleStatusChange(item.id, st)}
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
  );
};
