/** Build the beginner-friendly ChatGPT prompt for an unfamiliar English word. */
export function buildChatGptWordPrompt(word: string): string {
  const cleanWord = word.trim();
  return [
    'I am learning English. Please explain the following English word in very simple language so that a beginner can understand it.',
    '',
    `**Word:** ${cleanWord}`,
    '',
    'Please provide:',
    '',
    '1. **Simple English Meaning:** Explain the word in easy English.',
    '2. **Tamil Meaning:** Explain the meaning in simple Tamil.',
    '3. **English Examples:** Give 1 or 2 simple English example sentences using this word.',
    '4. **Tamil Examples:** Give 1 or 2 simple Tamil example sentences with the same meaning.',
    '5. **Usage:** Explain where and how I can use this word in daily conversations.',
    '',
    'Keep everything beginner-friendly and easy to understand.',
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
