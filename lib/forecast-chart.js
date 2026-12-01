// Edistymiskäyrä arvosanavyöhykkeineen (SVG).
//   history: { 'VVVV-KK-PP': { pts, lo, hi } }, exams: [{ date, pts }], cfg: { maxPoints, grades },
//   examDate, proj: projection(...) tai null, today
import { esc } from './render-esc.js';

const dayNum = (d) => Math.round(new Date(d + 'T12:00:00').getTime() / 86400000);
const fmt = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
const shortDate = (d) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;

export function renderForecastChart({ history, exams, cfg, examDate, proj, today }) {
  const days = Object.keys(history).sort();
  const W = 340, H = 230, L = 30, R = 26, T = 12, B = 28;
  const start = days.length ? days[0] : today;
  let x0 = dayNum(start), x1 = Math.max(dayNum(today), examDate ? dayNum(examDate) : 0, x0 + 6);
  if (x1 - x0 < 6) x1 = x0 + 6;
  const X = (d) => L + ((W - L - R) * (dayNum(d) - x0)) / (x1 - x0);
  const Y = (p) => T + (H - T - B) * (1 - p / cfg.maxPoints);
  const parts = [];
  // arvosanavyöhykkeet
  const bounds = [0, ...cfg.grades, cfg.maxPoints];
  for (let g = 0; g <= 5; g++) {
    const lo = bounds[g], hi = bounds[g + 1];
    if (hi <= lo) continue;
    parts.push(`<rect class="band g${g}" x="${L}" y="${Y(hi)}" width="${W - L - R}" height="${Y(lo) - Y(hi)}"/>`);
    parts.push(`<text class="band-label" x="${W - R + 5}" y="${(Y(lo) + Y(hi)) / 2 + 4}">${g === 0 ? '–' : g}</text>`);
  }
  [0, cfg.maxPoints / 2, cfg.maxPoints].forEach((p) => parts.push(`<text class="tick" x="${L - 5}" y="${Y(p) + 4}" text-anchor="end">${fmt(p)}</text>`));
  // aika-akseli
  parts.push(`<text class="tick" x="${L}" y="${H - 8}">${shortDate(start)}</text>`);
  parts.push(`<line class="today" x1="${X(today)}" x2="${X(today)}" y1="${T}" y2="${H - B}"/>`);
  parts.push(`<text class="tick strong" x="${X(today)}" y="${H - 8}" text-anchor="middle">tänään</text>`);
  if (examDate) {
    parts.push(`<line class="examline" x1="${X(examDate)}" x2="${X(examDate)}" y1="${T}" y2="${H - B}"/>`);
    parts.push(`<text class="tick strong" x="${X(examDate)}" y="${H - 8}" text-anchor="end">tentti ${shortDate(examDate)}</text>`);
  }
  if (days.length) {
    // epävarmuusvyö
    const top = days.map((d) => `${X(d).toFixed(1)},${Y(history[d].hi).toFixed(1)}`);
    const bot = days.slice().reverse().map((d) => `${X(d).toFixed(1)},${Y(history[d].lo).toFixed(1)}`);
    parts.push(`<polygon class="ci" points="${[...top, ...bot].join(' ')}"/>`);
    parts.push(`<polyline class="est" points="${days.map((d) => `${X(d).toFixed(1)},${Y(history[d].pts).toFixed(1)}`).join(' ')}"/>`);
    const last = days[days.length - 1];
    parts.push(`<circle class="est-dot" cx="${X(last)}" cy="${Y(history[last].pts)}" r="4.5"/>`);
  }
  if (proj) parts.push(`<line class="proj" x1="${X(proj.from)}" y1="${Y(proj.fromPts)}" x2="${X(proj.to)}" y2="${Y(proj.pts)}"/><circle class="proj-dot" cx="${X(proj.to)}" cy="${Y(proj.pts)}" r="4"/>`);
  (exams || []).forEach((e) => { if (dayNum(e.date) >= x0) parts.push(`<rect class="exam-pt" x="${X(e.date) - 4}" y="${Y(e.pts) - 4}" width="8" height="8" transform="rotate(45 ${X(e.date)} ${Y(e.pts)})"><title>Koeharjoitus ${esc(fmt(e.pts))} p</title></rect>`); });
  return `<figure class="figure fchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tenttiennusteen kehitys">${parts.join('')}</svg>
  <figcaption class="legend"><span><i class="lg est"></i>arvio</span><span><i class="lg ci"></i>epävarmuus</span>${proj ? '<span><i class="lg proj"></i>nykyvauhdilla</span>' : ''}<span><i class="lg exam"></i>koeharjoitus</span></figcaption></figure>`;
}
