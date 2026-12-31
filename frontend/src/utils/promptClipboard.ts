/** Build the structured beginner-friendly ChatGPT prompt for an unfamiliar English word. */
export function buildChatGptWordPrompt(word: string): string {
  const cleanWord = word.trim();
  return [
    'I am learning English. Please explain the following English word in simple, beginner-friendly language.',
    '',
    `WORD=${cleanWord}`,
    '',
    'Please provide your response in the exact KEY=VALUE format below so I can paste it directly into SpeakFlow:',
    '',
    `WORD=${cleanWord}`,
    'ENGLISH_MEANING=[Simple and clear English meaning]',
    'TAMIL_MEANING=[Simple Tamil meaning]',
    'EXAMPLE_SENTENCE=[1 or 2 simple English example sentences]',
    'TAMIL_EXAMPLE=[1 or 2 simple Tamil example sentences]',
    '',
    'Rules:',
    '- Keep each key name exact: WORD, ENGLISH_MEANING, TAMIL_MEANING, EXAMPLE_SENTENCE, TAMIL_EXAMPLE.',
    '- Use simple, beginner-friendly English.',
    '- Provide accurate, natural Tamil translations.',
    '- Keep all values short and easy to understand.',
    '- Do not add extra introductions or conclusions outside those five lines.',
  ].join('\n');
}

/**
 * Copy text reliably across modern and restricted clipboard contexts.
 * Returns true when copied automatically, or false when browser permissions deny access.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below handles non-HTTPS contexts or Safari/Firefox gesture restrictions
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

/**
 * Read text from the browser clipboard when permission is available.
 * Returns null if clipboard read is unsupported or blocked.
 */
export async function readClipboardTextSafely(): Promise<string | null> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
    return null;
  }
  try {
    const text = await navigator.clipboard.readText();
    return text;
  } catch {
    return null;
  }
}
