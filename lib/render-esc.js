// HTML-escapointi (erillisenä moduulina, jotta render.js ja glossary.js eivät tuo toisiaan ristiin).
export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
