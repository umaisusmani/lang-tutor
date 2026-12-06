/**
 * Tidy an Ask answer that may have been cut off by the output-token cap.
 *
 * The cap counts the model's hidden reasoning tokens as well as the visible
 * answer, so a long-ish answer can stop mid-sentence ("...which is why the verb
 * goes to the end because **"). We can't know from the text stream that it was
 * cut, so this looks at the shape of the ending instead: if the answer doesn't
 * end like a sentence, drop the dangling fragment back to the last complete
 * sentence, and never leave an unmatched ** or * that would render as a stray
 * asterisk or bold the rest of the panel.
 */
// Trailing * / _ are allowed: a finished sentence can close a bold or italic span.
const SENTENCE_END = /[.!?…:)"'”’»][*_]*$/;

function balanceEmphasis(text: string): string {
  let out = text;
  // An odd number of ** means one is dangling: remove the last.
  if ((out.match(/\*\*/g) ?? []).length % 2 === 1) {
    const i = out.lastIndexOf('**');
    out = out.slice(0, i) + out.slice(i + 2);
  }
  // Same for single * (italics), ignoring the ** pairs and "* " bullets.
  const singles = [...out.replace(/\*\*/g, '').matchAll(/(?<!^|\n)\*(?!\s)|(?<=\S)\*/g)];
  if (singles.length % 2 === 1) {
    const i = out.lastIndexOf('*');
    out = out.slice(0, i) + out.slice(i + 1);
  }
  return out.trimEnd();
}

export function tidyAnswer(raw: string): string {
  // Balance first: a dangling ** at the very end would otherwise look like a
  // finished sentence ("...use **") and the fragment before it would survive.
  let text = balanceEmphasis(raw.trimEnd());
  if (!text) return text;

  // A trailing "-" or "- " is a bullet whose text never arrived.
  text = text.replace(/(?:^|\n)\s*[-*]\s*$/, '').trimEnd();

  if (!SENTENCE_END.test(text)) {
    // Cut back to the last sentence end, but only if there is a real sentence
    // there (20+ chars); otherwise a short one-liner would be gutted to nothing.
    const lastEnd = Math.max(
      text.lastIndexOf('. '),
      text.lastIndexOf('! '),
      text.lastIndexOf('? '),
      text.lastIndexOf('.\n'),
    );
    if (lastEnd >= 20) text = text.slice(0, lastEnd + 1);
    else text = `${text.replace(/[,;\s]+$/, '')}…`;
  }
  return balanceEmphasis(text);
}
