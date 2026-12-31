/** Build the beginner-friendly ChatGPT prompt for an unfamiliar English word. */
export function buildChatGptWordPrompt(word: string): string {
  const cleanWord = word.trim();
  return [
    'I am learning English. Please explain the following English word in simple, beginner-friendly language.',
    '',
    `**Word:** ${cleanWord}`,
    '',
    'Please provide the result using exactly the following structure:',
    '',
    '**Word:** [English word]',
    '',
    '**English Meaning:** [Simple and clear English meaning]',
    '',
    '**Tamil Meaning:** [Simple Tamil meaning]',
    '',
    '**Example Sentence:** [1 or 2 simple English example sentences]',
    '',
    '**Tamil Example:** [1 or 2 simple Tamil example sentences]',
    '',
    'Additional instructions:',
    '- Use simple, beginner-friendly English.',
    '- Provide accurate Tamil translations.',
    '- Use natural English and Tamil.',
    '- Give 1 or 2 practical example sentences.',
    '- Keep all explanations short and easy to understand.',
    '- Do not add unnecessary introductions or conclusions.',
    '- Do not change the five field names.',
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
