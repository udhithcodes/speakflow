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

export interface PassageWordToken {
  raw: string;
  index: number;
  isSpeakable: boolean;
  speakableIndex: number;
  canonicalParts: string[];
  cleanDisplay: string;
}

export interface IncomingSpeechToken {
  raw: string;
  canonicalParts: string[];
  alternatives?: string[];
  isPendingTail?: boolean;
  confidence?: number;
}

export interface WordStreamState {
  currentSpeakableIdx: number;
  subPartIdx: number;
  completedCount: number;
  incorrectAttempts: number;
  isCurrentIncorrect: boolean;
  lastHeardWord: string | null;
  statusDetail: string | null;
}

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
  '11': 'eleven',
  '12': 'twelve',
  '15': 'fifteen',
  '20': 'twenty',
  '30': 'thirty',
  '40': 'forty',
  '50': 'fifty',
  '60': 'sixty',
  '100': 'hundred',
};

// Standard US/UK spelling equivalents & strict English homophone groups
// so speech recognition homophone guesses (e.g. "their" vs "there") don't stall valid speech,
// while distinct words remain strictly rejected.
const SPELLING_VARIANTS: Record<string, string> = {
  practise: 'practice',
  practised: 'practiced',
  practising: 'practicing',
  colour: 'color',
  colours: 'colors',
  favourite: 'favorite',
  favourites: 'favorites',
  organise: 'organize',
  organised: 'organized',
  organising: 'organizing',
  recognise: 'recognize',
  recognised: 'recognized',
  centre: 'center',
  travelling: 'traveling',
  travelled: 'traveled',
  programme: 'program',
  learnt: 'learned',
  farther: 'further',
};

const HOMOPHONE_GROUPS: string[][] = [
  ['to', 'too', 'two'],
  ['there', 'their'],
  ['here', 'hear'],
  ['know', 'no'],
  ['new', 'knew'],
  ['write', 'right'],
  ['for', 'four'],
  ['one', 'won'],
  ['by', 'buy'],
  ['see', 'sea'],
  ['our', 'hour'],
  ['son', 'sun'],
  ['weak', 'week'],
  ['wear', 'where'],
  ['wait', 'weight'],
  ['meet', 'meat'],
  ['peace', 'piece'],
  ['whole', 'hole'],
  ['passed', 'past'],
  ['aloud', 'allowed'],
  ['break', 'brake'],
  ['wood', 'would'],
  ['read', 'red'],
  ['hi', 'high'],
  ['eye', 'i'],
  ['ok', 'okay'],
];

const CANONICAL_HOMOPHONE_MAP = new Map<string, Set<string>>();
for (const group of HOMOPHONE_GROUPS) {
  const shared = new Set(group);
  for (const w of group) {
    CANONICAL_HOMOPHONE_MAP.set(w, shared);
  }
}

export function normalizeRawToken(raw: string): string[] {
  const unifiedQuotes = raw
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase();

  const stripped = unifiedQuotes.replace(/^[^a-z0-9]+|[^a-z0-9']+$/g, '').replace(/'+$/g, '');
  if (!stripped) return [];

  if (DIGIT_WORDS[stripped]) {
    return [DIGIT_WORDS[stripped]];
  }

  if (CONTRACTION_EXPANSIONS[stripped]) {
    return CONTRACTION_EXPANSIONS[stripped];
  }

  if (stripped.includes('-')) {
    const parts = stripped.split('-').flatMap((p) => normalizeRawToken(p));
    if (parts.length > 0) return parts;
  }

  const alnum = stripped.replace(/[^a-z0-9]/g, '');
  if (!alnum) return [];
  return [SPELLING_VARIANTS[alnum] ?? alnum];
}

function areSingleTokensEquivalent(expectedCanonical: string, spokenCanonical: string): boolean {
  const exp = SPELLING_VARIANTS[expectedCanonical] ?? expectedCanonical;
  const spk = SPELLING_VARIANTS[spokenCanonical] ?? spokenCanonical;
  if (exp === spk) return true;

  const homophones = CANONICAL_HOMOPHONE_MAP.get(exp);
  if (homophones && homophones.has(spk)) {
    return true;
  }
  return false;
}

/**
 * Splits a reading passage into display tokens while identifying speakable words
 * and canonical sub-parts for contraction/punctuation-safe word-by-word matching.
 */
export function tokenizePassageWords(passage: string): PassageWordToken[] {
  const rawTokens = passage.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  let nextSpeakableIdx = 0;

  return rawTokens.map((raw, index) => {
    const canonicalParts = normalizeRawToken(raw);
    const isSpeakable = canonicalParts.length > 0;
    const speakableIndex = isSpeakable ? nextSpeakableIdx++ : -1;
    const cleanDisplay =
      raw
        .replace(/[’‘]/g, "'")
        .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '') || raw;

    return {
      raw,
      index,
      isSpeakable,
      speakableIndex,
      canonicalParts,
      cleanDisplay,
    };
  });
}

/**
 * Tokenizes a recognized speech transcript snippet into canonical word parts.
 */
export function tokenizeRecognizedTranscript(
  transcript: string,
  options?: { markLastAsPending?: boolean; alternativeTranscripts?: string[]; confidence?: number }
): IncomingSpeechToken[] {
  const words = transcript.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const altTokenLists = (options?.alternativeTranscripts ?? []).map((alt) =>
    alt.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  );

  const tokens: IncomingSpeechToken[] = [];
  words.forEach((raw, idx) => {
    const canonicalParts = normalizeRawToken(raw);
    if (canonicalParts.length === 0) return;

    const altCandidates: string[] = [];
    for (const altWords of altTokenLists) {
      const candidate = altWords[idx];
      if (candidate) altCandidates.push(candidate);
    }

    tokens.push({
      raw,
      canonicalParts,
      alternatives: altCandidates,
      isPendingTail: Boolean(options?.markLastAsPending && idx === words.length - 1),
      confidence: options?.confidence,
    });
  });

  return tokens;
}

/**
 * Advances real-time word-by-word speaking state from newly recognized tokens.
 * - Never advances past an incorrect or uncertain word.
 * - Handles multi-part contractions (e.g. "you'll" <-> "you will").
 * - Holds pending interim tail tokens until matched, followed by another word, or finalized.
 */
export function advanceWordStream(
  speakableWords: PassageWordToken[],
  prevState: WordStreamState,
  newTokens: IncomingSpeechToken[]
): { nextState: WordStreamState; consumedTokens: number } {
  let currentSpeakableIdx = prevState.currentSpeakableIdx;
  let subPartIdx = prevState.subPartIdx;
  let completedCount = prevState.completedCount;
  let incorrectAttempts = prevState.incorrectAttempts;
  let isCurrentIncorrect = prevState.isCurrentIncorrect;
  let lastHeardWord = prevState.lastHeardWord;
  let statusDetail = prevState.statusDetail;
  let consumedTokens = 0;

  for (let i = 0; i < newTokens.length; i += 1) {
    if (currentSpeakableIdx >= speakableWords.length) break;

    const tok = newTokens[i];
    const targetWord = speakableWords[currentSpeakableIdx];
    const targetPart = targetWord.canonicalParts[subPartIdx];

    // Check low ASR confidence (< 0.35 when browser provides confidence score)
    const isLowConfidence =
      typeof tok.confidence === 'number' && tok.confidence > 0 && tok.confidence < 0.35;

    // Candidate part arrays from primary token + valid alternatives
    const candidatePartLists: string[][] = [tok.canonicalParts];
    if (!isLowConfidence && tok.alternatives) {
      for (const altRaw of tok.alternatives) {
        const altNorm = normalizeRawToken(altRaw);
        if (altNorm.length > 0) candidatePartLists.push(altNorm);
      }
    }

    // Attempt full/partial part matching against current target word
    let matchedPartsCount = 0;
    let matchedCompleteWord = false;
    let advancedAcrossMultiWord = false;

    if (!isLowConfidence) {
      for (const candidateParts of candidatePartLists) {
        // Case 1: Incoming token has multiple parts (e.g., ASR output "you'll" while passage has "you will")
        if (
          subPartIdx === 0 &&
          targetWord.canonicalParts.length === 1 &&
          candidateParts.length > 1 &&
          currentSpeakableIdx + candidateParts.length <= speakableWords.length
        ) {
          let multiOk = true;
          for (let m = 0; m < candidateParts.length; m += 1) {
            const w = speakableWords[currentSpeakableIdx + m];
            if (
              w.canonicalParts.length !== 1 ||
              !areSingleTokensEquivalent(w.canonicalParts[0], candidateParts[m])
            ) {
              multiOk = false;
              break;
            }
          }
          if (multiOk) {
            currentSpeakableIdx += candidateParts.length;
            completedCount = currentSpeakableIdx;
            subPartIdx = 0;
            isCurrentIncorrect = false;
            lastHeardWord = tok.raw;
            statusDetail = `Matched "${tok.raw}" cleanly.`;
            consumedTokens += 1;
            advancedAcrossMultiWord = true;
            break;
          }
        }

        // Case 2: Standard part-by-part matching (1-part word OR multi-part contraction/hyphen)
        if (candidateParts.length === targetWord.canonicalParts.length - subPartIdx) {
          let allMatch = true;
          for (let k = 0; k < candidateParts.length; k += 1) {
            if (
              !areSingleTokensEquivalent(
                targetWord.canonicalParts[subPartIdx + k],
                candidateParts[k]
              )
            ) {
              allMatch = false;
              break;
            }
          }
          if (allMatch) {
            matchedPartsCount = candidateParts.length;
            matchedCompleteWord = true;
            break;
          }
        } else if (
          candidateParts.length === 1 &&
          targetPart &&
          areSingleTokensEquivalent(targetPart, candidateParts[0])
        ) {
          matchedPartsCount = 1;
          matchedCompleteWord = subPartIdx + 1 >= targetWord.canonicalParts.length;
          break;
        }
      }
    }

    if (advancedAcrossMultiWord) {
      continue;
    }

    if (matchedPartsCount > 0) {
      consumedTokens += 1;
      lastHeardWord = tok.raw;
      isCurrentIncorrect = false;

      if (matchedCompleteWord) {
        currentSpeakableIdx += 1;
        completedCount = currentSpeakableIdx;
        subPartIdx = 0;
        statusDetail =
          currentSpeakableIdx >= speakableWords.length
            ? 'All words pronounced correctly!'
            : `Correct: "${targetWord.cleanDisplay}"`;
      } else {
        subPartIdx += matchedPartsCount;
        statusDetail = `Keep going: finish "${targetWord.cleanDisplay}"`;
      }
      continue;
    }

    // If still interim at the very tail of speech buffer, wait briefly before flagging incorrect
    if (tok.isPendingTail) {
      break;
    }

    // Mismatch or uncertain recognition -> stay on currentSpeakableIdx!
    consumedTokens += 1;
    subPartIdx = 0;
    incorrectAttempts += 1;
    isCurrentIncorrect = true;
    lastHeardWord = tok.raw;
    statusDetail = isLowConfidence
      ? `Recognition was uncertain for "${targetWord.cleanDisplay}". Please speak clearly and try again.`
      : `Heard "${tok.raw}". Please say "${targetWord.cleanDisplay}" clearly to continue.`;
  }

  return {
    consumedTokens,
    nextState: {
      currentSpeakableIdx,
      subPartIdx,
      completedCount,
      incorrectAttempts,
      isCurrentIncorrect,
      lastHeardWord,
      statusDetail,
    },
  };
}
