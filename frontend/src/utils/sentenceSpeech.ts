export interface OrderedSentenceItem {
  order: number;
  numberLabel: string | null;
  text: string;
}

export interface OrderedSentencesResult {
  items: OrderedSentenceItem[];
  isNumbered: boolean;
}

const NUMBERED_PREFIX_REGEX = /^(\d{1,2})[.)]\s*(.+)$/;

/**
 * Split multi-line or numbered example blocks into ordered sentences (1 -> 2 -> 3).
 * Ensures sentence 1 always comes before sentence 2, strips leading number markers
 * from speech text so TTS reads complete natural sentences without saying "one, two",
 * and preserves exact order for both display and sequential playback.
 */
export function extractOrderedSentences(rawText?: string | null): OrderedSentencesResult {
  const trimmed = rawText?.replace(/\r\n?/g, '\n').trim() ?? '';
  if (!trimmed) {
    return { items: [], isNumbered: false };
  }

  // First break on explicit newlines, then split inline numbered markers (e.g. "1. ... 2. ...")
  const rawSegments: string[] = [];
  for (const line of trimmed.split('\n')) {
    const cleanLine = line.trim();
    if (!cleanLine) continue;

    // Split before "N. Text" or "N) Text" when preceded by sentence end or after an existing numbered item
    const inlineParts = /^\d{1,2}[.)]\s+/.test(cleanLine)
      ? cleanLine.split(/\s+(?=\d{1,2}[.)]\s+\S)/g)
      : cleanLine.split(/(?<=[.!?।॥])\s+(?=\d{1,2}[.)]\s+\S)/g);

    for (const part of inlineParts) {
      const p = part.trim();
      if (p) rawSegments.push(p);
    }
  }

  let hasExplicitNumbers = false;
  const parsed = rawSegments.map((seg, idx) => {
    const m = seg.match(NUMBERED_PREFIX_REGEX);
    if (m) {
      hasExplicitNumbers = true;
      const num = Number.parseInt(m[1], 10);
      return {
        order: Number.isFinite(num) ? num : idx + 1,
        originalIndex: idx,
        numberLabel: `${m[1]}.`,
        text: m[2].trim(),
      };
    }
    return {
      order: idx + 1,
      originalIndex: idx,
      numberLabel: null,
      text: seg.trim(),
    };
  }).filter((item) => item.text.length > 0);

  if (parsed.length === 0) {
    return { items: [], isNumbered: false };
  }

  if (hasExplicitNumbers) {
    parsed.sort((a, b) => a.order - b.order || a.originalIndex - b.originalIndex);
  }

  return {
    items: parsed.map(({ order, numberLabel, text }) => ({ order, numberLabel, text })),
    isNumbered: hasExplicitNumbers || parsed.length > 1,
  };
}
