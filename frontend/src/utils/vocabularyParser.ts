export interface ParsedVocabularyEntry {
  word: string;
  englishMeaning: string;
  tamilMeaning: string;
  exampleSentence: string;
  tamilExample: string;
}

export type VocabularyParseResult =
  | {
      ok: true;
      data: ParsedVocabularyEntry;
      matchedKeys: Array<keyof ParsedVocabularyEntry>;
    }
  | {
      ok: false;
      error: string;
      partial: ParsedVocabularyEntry;
      matchedKeys: Array<keyof ParsedVocabularyEntry>;
    };

type FieldKey = keyof ParsedVocabularyEntry;

const NORMALIZED_LABEL_MAP: Record<string, FieldKey> = {
  WORD: 'word',
  ENGLISH_WORD: 'word',
  SELECTED_WORD: 'word',
  VOCABULARY_WORD: 'word',
  TERM: 'word',

  ENGLISH_MEANING: 'englishMeaning',
  SIMPLE_ENGLISH_MEANING: 'englishMeaning',
  MEANING_ENGLISH: 'englishMeaning',
  MEANING_IN_ENGLISH: 'englishMeaning',
  ENGLISH_DEFINITION: 'englishMeaning',
  DEFINITION: 'englishMeaning',
  MEANING: 'englishMeaning',

  TAMIL_MEANING: 'tamilMeaning',
  SIMPLE_TAMIL_MEANING: 'tamilMeaning',
  MEANING_TAMIL: 'tamilMeaning',
  MEANING_IN_TAMIL: 'tamilMeaning',

  EXAMPLE_SENTENCE: 'exampleSentence',
  EXAMPLE_SENTENCES: 'exampleSentence',
  ENGLISH_EXAMPLE: 'exampleSentence',
  ENGLISH_EXAMPLES: 'exampleSentence',
  ENGLISH_EXAMPLE_SENTENCE: 'exampleSentence',
  ENGLISH_EXAMPLE_SENTENCES: 'exampleSentence',
  EXAMPLE: 'exampleSentence',

  TAMIL_EXAMPLE: 'tamilExample',
  TAMIL_EXAMPLES: 'tamilExample',
  TAMIL_EXAMPLE_SENTENCE: 'tamilExample',
  TAMIL_EXAMPLE_SENTENCES: 'tamilExample',
  EXAMPLE_TAMIL: 'tamilExample',
};

const STOP_LINE_REGEX =
  /^(?:[-*_]{3,}|```|let\s+me\s+know\b|hope\s+this\s+helps\b|feel\s+free\s+to\b|would\s+you\s+like\b|if\s+you\s+need\b|usage\s*:|usage\s*=)/i;

const PLACEHOLDER_REGEX =
  /^\[(?:english\s+word|simple\s+and\s+clear\s+english\s+meaning|simple\s+tamil\s+meaning|1\s+or\s+2\s+simple\s+(?:english|tamil)\s+example\s+sentences)\]$/i;

function normalizeLabelToKey(rawLabel: string): FieldKey | null {
  const cleaned = rawLabel
    .replace(/[*`"'[\]()]/g, '')
    .replace(/^_+|_+$/g, '')
    .replace(/^(?:export|const|let|var)\s+/i, '')
    .trim();
  if (!cleaned) return null;

  const upperKey = cleaned
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return NORMALIZED_LABEL_MAP[upperKey] ?? null;
}

function stripMarkdownWrappers(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length < 2) return trimmed;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  const matchingPair =
    (first === '"' && last === '"') ||
    (first === "'" && last === "'") ||
    (first === '“' && last === '”');
  if (!matchingPair) return trimmed;
  const inner = trimmed.slice(1, -1);
  // Preserve quotes inside multi-sentence strings like '"Sentence 1." "Sentence 2."'
  if (inner.includes(first) || inner.includes(last)) {
    return trimmed;
  }
  return inner.trim();
}

function cleanLineDecorations(rawLine: string): string {
  return rawLine
    .trim()
    .replace(/^[#>*•\-–—]+\s*/, '')
    .replace(/^\d+[.)]\s*/, '')
    .trim();
}

function matchFieldHeading(rawLine: string): { key: FieldKey; inlineValue: string } | null {
  const candidate = cleanLineDecorations(rawLine);
  if (!candidate || candidate.startsWith('```')) return null;

  // 1. Prefer KEY=VALUE (Vercel .env style, e.g. WORD=Highlight or **ENGLISH_MEANING=** ...)
  const eqMatch = candidate.match(/^[*_` ]*([A-Za-z][A-Za-z0-9_ -]{1,42}?)[*_` ]*=\s*(.*)$/);
  if (eqMatch) {
    const key = normalizeLabelToKey(eqMatch[1]);
    if (key) {
      const rest = eqMatch[2].replace(/^[*_`]+\s*/, '').trim();
      return { key, inlineValue: rest };
    }
  }

  // 2. Fallback KEY: VALUE or Label: Value (including **Word:** Highlight / Word - Highlight)
  const colonMatch = candidate.match(/^[*_` ]*([A-Za-z][A-Za-z0-9_ -]{1,42}?)[*_` ]*[:：]\s*(.*)$/);
  if (colonMatch) {
    const key = normalizeLabelToKey(colonMatch[1]);
    if (key) {
      const rest = colonMatch[2].replace(/^[*_`]+\s*/, '').trim();
      return { key, inlineValue: rest };
    }
  }

  // 3. Support "Word - Highlight" style hyphen delimiter when followed by whitespace
  const dashMatch = candidate.match(/^[*_` ]*([A-Za-z][A-Za-z0-9_ ]{1,36}?)[*_` ]+\s[-–]\s+(.+)$/);
  if (dashMatch) {
    const key = normalizeLabelToKey(dashMatch[1]);
    if (key) {
      return { key, inlineValue: dashMatch[2].trim() };
    }
  }

  return null;
}

function cleanCollectedLines(lines: string[]): string {
  const cleanedLines = lines
    .map((line) => line.trim().replace(/^[•\-*]\s+/, '').trim())
    .map(stripMarkdownWrappers)
    .map(stripOuterQuotes)
    .filter((line) => line.length > 0 && !PLACEHOLDER_REGEX.test(line));

  if (cleanedLines.length === 0) return '';
  const hasMultipleNumbered =
    cleanedLines.length > 1 && cleanedLines.some((line) => /^\d{1,2}[.)]\s+/.test(line));
  return stripOuterQuotes(cleanedLines.join(hasMultipleNumbered ? '\n' : ' ').trim());
}

/**
 * Parse Vercel-style KEY=VALUE or ChatGPT labeled vocabulary responses into
 * SpeakFlow's five independent fields. Never dumps unparsed content into a single field.
 */
export function parseChatGptVocabularyResponse(rawText: string): VocabularyParseResult {
  const normalizedInput = rawText
    .replace(/\r\n?/g, '\n')
    .replace(
      /\s+(?=(?:WORD|ENGLISH_WORD|SELECTED_WORD|ENGLISH_MEANING|TAMIL_MEANING|EXAMPLE_SENTENCE|TAMIL_EXAMPLE)\s*=)/g,
      '\n'
    )
    .trim();
  const buckets: Record<FieldKey, string[]> = {
    word: [],
    englishMeaning: [],
    tamilMeaning: [],
    exampleSentence: [],
    tamilExample: [],
  };
  const matchedOrder: FieldKey[] = [];

  let activeKey: FieldKey | null = null;
  let sawBlankAfterContent = false;

  for (const rawLine of normalizedInput.split('\n')) {
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      if (activeKey && buckets[activeKey].length > 0) {
        activeKey = null;
      }
      continue;
    }

    if (!trimmed) {
      if (activeKey && buckets[activeKey].length > 0) {
        sawBlankAfterContent = true;
      }
      continue;
    }

    const heading = matchFieldHeading(trimmed);
    if (heading) {
      activeKey = heading.key;
      sawBlankAfterContent = false;
      if (!matchedOrder.includes(heading.key)) {
        matchedOrder.push(heading.key);
      }
      if (heading.inlineValue) {
        buckets[activeKey].push(heading.inlineValue);
      }
      continue;
    }

    if (!activeKey) {
      continue;
    }

    const strippedCheck = stripMarkdownWrappers(cleanLineDecorations(trimmed));
    if (STOP_LINE_REGEX.test(trimmed) || STOP_LINE_REGEX.test(strippedCheck)) {
      activeKey = null;
      continue;
    }

    if (
      sawBlankAfterContent &&
      (activeKey === 'tamilMeaning' || activeKey === 'tamilExample') &&
      !/[\u0B80-\u0BFF]/.test(trimmed) &&
      !/^\d+[.)]\s+/.test(trimmed)
    ) {
      activeKey = null;
      continue;
    }

    if (sawBlankAfterContent && activeKey === 'word' && buckets.word.length > 0) {
      activeKey = null;
      continue;
    }

    sawBlankAfterContent = false;
    buckets[activeKey].push(trimmed);
  }

  const partial: ParsedVocabularyEntry = {
    word: cleanCollectedLines(buckets.word),
    englishMeaning: cleanCollectedLines(buckets.englishMeaning),
    tamilMeaning: cleanCollectedLines(buckets.tamilMeaning),
    exampleSentence: cleanCollectedLines(buckets.exampleSentence),
    tamilExample: cleanCollectedLines(buckets.tamilExample),
  };

  const missing: string[] = [];
  if (!partial.word) missing.push('Word (WORD)');
  if (!partial.englishMeaning) missing.push('English Meaning (ENGLISH_MEANING)');

  if (missing.length > 0) {
    return {
      ok: false,
      error: `Missing required field${missing.length > 1 ? 's' : ''}: ${missing.join(' and ')}.`,
      partial,
      matchedKeys: matchedOrder,
    };
  }

  return { ok: true, data: partial, matchedKeys: matchedOrder };
}

/**
 * Detect whether a clipboard paste into an individual input field contains
 * structured multi-key vocabulary data (like Vercel env var paste).
 */
export function isStructuredVocabularyPaste(rawText: string): boolean {
  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return false;
  const parsed = parseChatGptVocabularyResponse(normalized);
  if (parsed.matchedKeys.length >= 2) return true;
  if (normalized.includes('\n') && parsed.matchedKeys.length >= 1) return true;
  return false;
}
