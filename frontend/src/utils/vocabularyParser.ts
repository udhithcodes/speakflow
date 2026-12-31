export interface ParsedVocabularyEntry {
  word: string;
  englishMeaning: string;
  tamilMeaning: string;
  exampleSentence: string;
  tamilExample: string;
}

export type VocabularyParseResult =
  | { ok: true; data: ParsedVocabularyEntry }
  | { ok: false; error: string; partial: ParsedVocabularyEntry };

type FieldKey = keyof ParsedVocabularyEntry;

const FIELD_PATTERNS: ReadonlyArray<{ key: FieldKey; regex: RegExp }> = [
  {
    key: 'word',
    regex: /^(?:selected\s+word|english\s+word|word)$/i,
  },
  {
    key: 'englishMeaning',
    regex: /^(?:simple\s+english\s+meaning|english\s+meaning)$/i,
  },
  {
    key: 'tamilMeaning',
    regex: /^(?:simple\s+tamil\s+meaning|tamil\s+meaning)$/i,
  },
  {
    key: 'exampleSentence',
    regex: /^(?:english\s+example\s+sentences?|english\s+examples?|example\s+sentences?)$/i,
  },
  {
    key: 'tamilExample',
    regex: /^(?:tamil\s+example\s+sentences?|tamil\s+examples?)$/i,
  },
];

const STOP_LINE_REGEX =
  /^(?:[-*_]{3,}|let\s+me\s+know\b|hope\s+this\s+helps\b|feel\s+free\s+to\b|would\s+you\s+like\b|if\s+you\s+need\b|usage\s*:)/i;

const PLACEHOLDER_REGEX =
  /^\[(?:english\s+word|simple\s+and\s+clear\s+english\s+meaning|simple\s+tamil\s+meaning|1\s+or\s+2\s+simple\s+(?:english|tamil)\s+example\s+sentences)\]$/i;

function stripMarkdownWrappers(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanLabelPrefix(line: string): string {
  return line
    .trim()
    .replace(/^[#>*•\-–—]+\s*/, '')
    .replace(/^\d+[.)]\s*/, '')
    .replace(/^[*_`\s]+/, '')
    .trim();
}

function matchFieldHeading(rawLine: string): { key: FieldKey; inlineValue: string } | null {
  const withoutList = cleanLabelPrefix(rawLine);
  if (!withoutList) return null;

  // Match patterns like:
  // "Word: Highlight", "**Word:** Highlight", "**Word**: Highlight", "Tamil Meaning - ..."
  const match = withoutList.match(/^([A-Za-z][A-Za-z\s]{1,36}?)[*_`]*\s*[:：\-]\s*(.*)$/);
  if (!match) return null;

  const rawLabel = match[1].replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
  const rest = match[2].replace(/^[*_`:\s]+/, '').trim();

  for (const { key, regex } of FIELD_PATTERNS) {
    if (regex.test(rawLabel)) {
      return { key, inlineValue: rest };
    }
  }
  return null;
}

function cleanCollectedLines(lines: string[]): string {
  const cleanedLines = lines
    .map((line) =>
      line
        .trim()
        .replace(/^[•\-*]\s+/, '')
        .trim()
    )
    .map(stripMarkdownWrappers)
    .filter((line) => line.length > 0 && !PLACEHOLDER_REGEX.test(line));

  if (cleanedLines.length === 0) return '';

  const joined = cleanedLines.join(' ').trim();
  if (
    joined.length >= 2 &&
    ((joined.startsWith('"') && joined.endsWith('"') && !joined.slice(1, -1).includes('"')) ||
      (joined.startsWith('“') &&
        joined.endsWith('”') &&
        !joined.slice(1, -1).includes('“') &&
        !joined.slice(1, -1).includes('”')))
  ) {
    return joined.slice(1, -1).trim();
  }
  return joined;
}

/**
 * Parse a structured ChatGPT vocabulary response into the five SpeakFlow fields.
 * Tolerates plain text, Markdown bold/headings, numbered/bulleted lists, blank
 * lines, missing optional fields, conversational filler, and Tamil Unicode.
 */
export function parseChatGptVocabularyResponse(rawText: string): VocabularyParseResult {
  const normalizedInput = rawText.replace(/\r\n?/g, '\n').trim();
  const buckets: Record<FieldKey, string[]> = {
    word: [],
    englishMeaning: [],
    tamilMeaning: [],
    exampleSentence: [],
    tamilExample: [],
  };

  let activeKey: FieldKey | null = null;
  let sawBlankAfterContent = false;

  for (const rawLine of normalizedInput.split('\n')) {
    const trimmed = rawLine.trim();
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
      if (heading.inlineValue) {
        buckets[activeKey].push(heading.inlineValue);
      }
      continue;
    }

    if (!activeKey) {
      // Ignore any introductory ChatGPT text before the first vocabulary label
      continue;
    }

    const strippedCheck = stripMarkdownWrappers(cleanLabelPrefix(trimmed));
    if (STOP_LINE_REGEX.test(trimmed) || STOP_LINE_REGEX.test(strippedCheck)) {
      activeKey = null;
      continue;
    }

    // Ignore trailing English conversational outro separated by a blank line after Tamil fields
    if (
      sawBlankAfterContent &&
      (activeKey === 'tamilMeaning' || activeKey === 'tamilExample') &&
      !/[\u0B80-\u0BFF]/.test(trimmed) &&
      !/^\d+[.)]\s+/.test(trimmed)
    ) {
      activeKey = null;
      continue;
    }

    // Most word/meaning fields are concise single values unless wrapped immediately without blank lines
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

  if (!partial.word || !partial.englishMeaning) {
    return {
      ok: false,
      error: 'Please enter a valid word and English meaning.',
      partial,
    };
  }

  return { ok: true, data: partial };
}
