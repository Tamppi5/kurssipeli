// Jakaa tekstin osiin: tavallinen teksti, $...$ (tekstin seassa) ja $$...$$ (oma rivi).
// Käytössä sekä selaimessa että validaattorissa, jotta molemmat tulkitsevat kaavat samoin.
export function splitMath(text) {
  const out = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ type: 'text', value: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: 'display', value: m[1] });
    else out.push({ type: 'inline', value: m[2] });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
}

export function dollarCount(text) {
  return (text.match(/\$/g) || []).length;
}

export const KATEX_OPTIONS = { throwOnError: true, strict: 'ignore', output: 'html' };
