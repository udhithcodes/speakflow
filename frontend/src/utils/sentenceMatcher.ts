export type WordMatchStatus = 'correct' | 'incorrect' | 'missing' | 'wrong_order';

export interface EvaluatedSentenceWord {
  text: string;
  normalized: string;
  status: WordMatchStatus;
}

export interface SentenceEvaluationResult {
  isMatchCorrect: boolean;
  scorePct: number;
  words: EvaluatedSentenceWord[];
  missingWords: string[];
  extraWords: string[];
  wrongOrderWords: string[];
  incorrectWords: string[];
  orderIssue: boolean;
  feedbackTitle: string;
  feedbackDetail: string;
}

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'eg',
  'ie',
  'am',
  'pm',
]);

const CONTRACTION_EXPANSIONS: Record<string, string[]> = {
  "i'm": ['i', 'am'],
  "you're": ['you', 'are'],
  "we're": ['we', 'are'],
  "they're": ['they', 'are'],
  "he's": ['he', 'is'],
  "she's": ['she', 'is'],
  "it's": ['it', 'is'],
  "that's": ['that', 'is'],
  "there's": ['there', 'is'],
  "here's": ['here', 'is'],
  "what's": ['what', 'is'],
  "who's": ['who', 'is'],
  "where's": ['where', 'is'],
  "when's": ['when', 'is'],
  "why's": ['why', 'is'],
  "how's": ['how', 'is'],
  "i'll": ['i', 'will'],
  "you'll": ['you', 'will'],
  "he'll": ['he', 'will'],
  "she'll": ['she', 'will'],
  "it'll": ['it', 'will'],
  "we'll": ['we', 'will'],
  "they'll": ['they', 'will'],
  "that'll": ['that', 'will'],
  "i've": ['i', 'have'],
  "you've": ['you', 'have'],
  "we've": ['we', 'have'],
  "they've": ['they', 'have'],
  "could've": ['could', 'have'],
  "would've": ['would', 'have'],
  "should've": ['should', 'have'],
  "i'd": ['i', 'would'],
  "you'd": ['you', 'would'],
  "he'd": ['he', 'would'],
  "she'd": ['she', 'would'],
  "we'd": ['we', 'would'],
  "they'd": ['they', 'would'],
  "isn't": ['is', 'not'],
  "aren't": ['are', 'not'],
  "wasn't": ['was', 'not'],
  "weren't": ['were', 'not'],
  "don't": ['do', 'not'],
  "doesn't": ['does', 'not'],
  "didn't": ['did', 'not'],
  "can't": ['can', 'not'],
  cannot: ['can', 'not'],
  "couldn't": ['could', 'not'],
  "won't": ['will', 'not'],
  "wouldn't": ['would', 'not'],
  "shouldn't": ['should', 'not'],
  "mustn't": ['must', 'not'],
  "haven't": ['have', 'not'],
  "hasn't": ['has', 'not'],
  "hadn't": ['had', 'not'],
  "let's": ['let', 'us'],
  gonna: ['going', 'to'],
  wanna: ['want', 'to'],
  gotta: ['got', 'to'],
};

const DIGIT_WORDS: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
};

/**
 * Splits a reading passage into clean individual sentences while keeping the
 * original wording and punctuation intact for Speaking Practice.
 */
export function extractPassageSentences(passage: string): string[] {
  const cleaned = passage.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    // Avoid splitting inside decimal numbers like "3.5"
    if (ch === '.' && i > 0 && i + 1 < cleaned.length && /\d/.test(cleaned[i - 1]) && /\d/.test(cleaned[i + 1])) {
      continue;
    }

    // Consume trailing closing quotes/brackets or ellipsis dots
    let end = i + 1;
    while (end < cleaned.length && (cleaned[end] === '.' || cleaned[end] === '"' || cleaned[end] === "'" || cleaned[end] === ')' || cleaned[end] === '”' || cleaned[end] === '’')) {
      end += 1;
    }

    // Avoid splitting on common abbreviations like "Mr." or "e.g."
    if (ch === '.') {
      const sliceBeforeDot = cleaned.slice(start, i);
      const lastToken = sliceBeforeDot.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
      if (ABBREVIATIONS.has(lastToken)) {
        i = end - 1;
        continue;
      }
    }

    // Check if followed by whitespace or end of string
    if (end >= cleaned.length || /\s/.test(cleaned[end])) {
      const candidate = cleaned.slice(start, end).trim();
      if (candidate.length > 0) {
        sentences.push(candidate);
      }
      start = end;
      while (start < cleaned.length && /\s/.test(cleaned[start])) {
        start += 1;
      }
      i = Math.max(i, start - 1);
    }
  }

  if (start < cleaned.length) {
    const tail = cleaned.slice(start).trim();
    if (tail.length > 0) {
      sentences.push(tail);
    }
  }

  return sentences;
}

function normalizeRawToken(raw: string): string[] {
  const unifiedQuotes = raw
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase();

  // Strip leading/trailing punctuation while retaining internal apostrophes/hyphens
  const stripped = unifiedQuotes.replace(/^[^a-z0-9]+|[^a-z0-9']+$/g, '').replace(/'+$/g, '');
  if (!stripped) return [];

  if (DIGIT_WORDS[stripped]) {
    return [DIGIT_WORDS[stripped]];
  }

  if (CONTRACTION_EXPANSIONS[stripped]) {
    return CONTRACTION_EXPANSIONS[stripped];
  }

  // Split hyphenated compound words into comparable sub-tokens (e.g., "well-known" -> ["well", "known"])
  if (stripped.includes('-')) {
    const parts = stripped.split('-').flatMap((p) => normalizeRawToken(p));
    if (parts.length > 0) return parts;
  }

  // Handle possessive trailing 's minimally if not in contraction map? Keep simple alnum+apostrophe
  const alnum = stripped.replace(/[^a-z0-9]/g, '');
  return alnum ? [alnum] : [];
}

interface CanonicalTargetToken {
  canonical: string;
  displayIdx: number;
}

interface LcsPair {
  tIdx: number;
  sIdx: number;
}

function computeLcsPairs(target: CanonicalTargetToken[], spoken: string[]): LcsPair[] {
  const m = target.length;
  const n = spoken.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (target[i].canonical === spoken[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const pairs: LcsPair[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (target[i].canonical === spoken[j]) {
      pairs.push({ tIdx: i, sIdx: j });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  return pairs;
}

/**
 * Evaluates a speech recognition transcript against a target English sentence,
 * classifying each original word as correct, wrong_order, incorrect, or missing.
 * Supports punctuation insensitivity, case folding, contractions, and order checks.
 */
export function evaluateSpokenSentence(
  targetSentence: string,
  spokenTranscript: string,
): SentenceEvaluationResult {
  const displayTokens = targetSentence.trim().split(/\s+/).filter(Boolean);
  const spokenRawTokens = spokenTranscript.trim().split(/\s+/).filter(Boolean);

  const canonicalTarget: CanonicalTargetToken[] = [];
  const displayCanonicalMap: string[][] = displayTokens.map((tok, displayIdx) => {
    const norms = normalizeRawToken(tok);
    norms.forEach((canonical) => {
      canonicalTarget.push({ canonical, displayIdx });
    });
    return norms;
  });

  const canonicalSpoken: string[] = spokenRawTokens.flatMap((tok) => normalizeRawToken(tok));

  if (canonicalSpoken.length === 0 || canonicalTarget.length === 0) {
    const words: EvaluatedSentenceWord[] = displayTokens.map((text, idx) => ({
      text,
      normalized: displayCanonicalMap[idx].join(' '),
      status: 'missing',
    }));
    return {
      isMatchCorrect: false,
      scorePct: 0,
      words,
      missingWords: displayTokens.map((w) => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '') || w),
      extraWords: [],
      wrongOrderWords: [],
      incorrectWords: [],
      orderIssue: false,
      feedbackTitle: "Good try! Let's practise again.",
      feedbackDetail: 'No speech transcript was detected. Tap the microphone and speak clearly.',
    };
  }

  const lcsPairs = computeLcsPairs(canonicalTarget, canonicalSpoken);
  const matchedTargetIdx = new Set<number>(lcsPairs.map((p) => p.tIdx));
  const matchedSpokenIdx = new Set<number>(lcsPairs.map((p) => p.sIdx));

  const targetTokenStatuses: WordMatchStatus[] = new Array<WordMatchStatus>(canonicalTarget.length).fill('missing');
  lcsPairs.forEach((p) => {
    targetTokenStatuses[p.tIdx] = 'correct';
  });

  // Track unused spoken indices for wrong-order detection first
  const unusedSpokenPool = new Map<string, number[]>();
  canonicalSpoken.forEach((tok, sIdx) => {
    if (!matchedSpokenIdx.has(sIdx)) {
      const list = unusedSpokenPool.get(tok) ?? [];
      list.push(sIdx);
      unusedSpokenPool.set(tok, list);
    }
  });

  const consumedSpokenAsReorder = new Set<number>();
  let wrongOrderCount = 0;

  for (let tIdx = 0; tIdx < canonicalTarget.length; tIdx += 1) {
    if (matchedTargetIdx.has(tIdx)) continue;
    const tok = canonicalTarget[tIdx].canonical;
    const candidates = unusedSpokenPool.get(tok);
    if (candidates && candidates.length > 0) {
      const sIdx = candidates.shift()!;
      consumedSpokenAsReorder.add(sIdx);
      targetTokenStatuses[tIdx] = 'wrong_order';
      wrongOrderCount += 1;
    }
  }

  // Within each gap between consecutive LCS anchors, pair remaining target vs spoken tokens
  // as substitutions ('incorrect'); unpaired targets stay 'missing', unpaired spoken become extraWords.
  const anchors: LcsPair[] = [
    { tIdx: -1, sIdx: -1 },
    ...lcsPairs,
    { tIdx: canonicalTarget.length, sIdx: canonicalSpoken.length },
  ];

  const extraWords: string[] = [];

  for (let k = 0; k < anchors.length - 1; k += 1) {
    const startT = anchors[k].tIdx + 1;
    const endT = anchors[k + 1].tIdx;
    const startS = anchors[k].sIdx + 1;
    const endS = anchors[k + 1].sIdx;

    const gapTargets: number[] = [];
    for (let t = startT; t < endT; t += 1) {
      if (targetTokenStatuses[t] !== 'wrong_order') {
        gapTargets.push(t);
      }
    }

    const gapSpoken: number[] = [];
    for (let s = startS; s < endS; s += 1) {
      if (!consumedSpokenAsReorder.has(s)) {
        gapSpoken.push(s);
      }
    }

    const subCount = Math.min(gapTargets.length, gapSpoken.length);
    for (let idx = 0; idx < subCount; idx += 1) {
      targetTokenStatuses[gapTargets[idx]] = 'incorrect';
    }
    for (let idx = subCount; idx < gapSpoken.length; idx += 1) {
      extraWords.push(canonicalSpoken[gapSpoken[idx]]);
    }
  }

  // Collapse canonical token statuses back to original display words
  const displayStatuses: WordMatchStatus[] = new Array<WordMatchStatus>(displayTokens.length).fill('correct');
  const displayBucket: Record<number, WordMatchStatus[]> = {};

  canonicalTarget.forEach((ct, tIdx) => {
    const list = displayBucket[ct.displayIdx] ?? [];
    list.push(targetTokenStatuses[tIdx]);
    displayBucket[ct.displayIdx] = list;
  });

  const missingWords: string[] = [];
  const incorrectWords: string[] = [];
  const wrongOrderWords: string[] = [];

  const words: EvaluatedSentenceWord[] = displayTokens.map((text, idx) => {
    const statuses = displayBucket[idx] ?? ['correct'];
    let finalStatus: WordMatchStatus = 'correct';
    if (statuses.includes('wrong_order')) {
      finalStatus = 'wrong_order';
    } else if (statuses.includes('incorrect')) {
      finalStatus = 'incorrect';
    } else if (statuses.includes('missing')) {
      finalStatus = 'missing';
    }
    displayStatuses[idx] = finalStatus;

    const cleanLabel = text.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '') || text;
    if (finalStatus === 'missing') missingWords.push(cleanLabel);
    if (finalStatus === 'incorrect') incorrectWords.push(cleanLabel);
    if (finalStatus === 'wrong_order') wrongOrderWords.push(cleanLabel);

    return {
      text,
      normalized: displayCanonicalMap[idx].join(' '),
      status: finalStatus,
    };
  });

  const m = canonicalTarget.length;
  const n = canonicalSpoken.length;
  const exactInOrderCount = lcsPairs.length;
  const extraPenalty = extraWords.length > 0 ? (extraWords.length / Math.max(m, n)) * 50 : 0;
  const rawScore = ((exactInOrderCount + wrongOrderCount * 0.45) / m) * 100 - extraPenalty;
  const scorePct = Math.max(0, Math.min(100, Math.round(rawScore)));

  const orderIssue = wrongOrderCount > 0;
  const allowedExtra = m >= 10 ? 1 : 0;
  const isMatchCorrect =
    exactInOrderCount === m &&
    !orderIssue &&
    missingWords.length === 0 &&
    incorrectWords.length === 0 &&
    extraWords.length <= allowedExtra;

  let feedbackTitle = "Good try! Let's practise again.";
  let feedbackDetail = '';

  if (isMatchCorrect) {
    feedbackTitle = 'Excellent! You pronounced the sentence correctly.';
    feedbackDetail =
      'Transcript match: 100% of target words detected in order (speech recognition checks word accuracy, not acoustic accent/intonation).';
  } else {
    const hints: string[] = [];
    if (missingWords.length > 0) hints.push(`Missing: ${missingWords.join(', ')}`);
    if (incorrectWords.length > 0) hints.push(`Check words: ${incorrectWords.join(', ')}`);
    if (wrongOrderWords.length > 0) hints.push(`Word order mismatch: ${wrongOrderWords.join(', ')}`);
    if (extraWords.length > 0) hints.push(`Extra words heard: ${extraWords.join(', ')}`);
    feedbackDetail = hints.join(' • ') || 'Try listening once more and speaking each word clearly.';
  }

  return {
    isMatchCorrect,
    scorePct,
    words,
    missingWords,
    extraWords,
    wrongOrderWords,
    incorrectWords,
    orderIssue,
    feedbackTitle,
    feedbackDetail,
  };
}
