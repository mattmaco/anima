// Key-term check for typed answers. It reports which terms were found; it never decides the mark.
import { esc } from "./text.mjs";

const WORD = /[\p{L}\p{N}]/u;
const MARK = /\p{M}/u;

// Lowercase, drop accents, fold superscripts and subscripts (NFKD: h² = h2), turn everything but letters and digits into single spaces.
// map[i] is the index in the original text of norm[i].
export function normalize(text) {
  const src = String(text ?? "");
  let norm = "";
  const map = [];
  for (let i = 0; i < src.length; i++) {
    for (const ch of src[i].toLowerCase().normalize("NFKD")) {
      if (MARK.test(ch)) continue;
      if (WORD.test(ch)) { norm += ch; map.push(i); }
      else if (norm.length && norm[norm.length - 1] !== " ") { norm += " "; map.push(i); }
    }
  }
  if (norm.endsWith(" ")) { norm = norm.slice(0, -1); map.pop(); }
  return { norm, map };
}

function wordsOf(norm) {
  const words = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(norm))) words.push({ t: m[0], s: m.index, e: m.index + m[0].length });
  return words;
}

const digits = (s) => s.replace(/\D/g, "");

// Optimal string alignment distance, capped: anything over 1 returns 2.
function within1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  const n = a.length, m = b.length;
  let prev2 = null, prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
    }
    prev2 = prev; prev = cur;
  }
  return prev[m] <= 1;
}

function formMatches(a, b) {
  return a === b || (b.length >= 5 && digits(a) === digits(b) && within1(a, b));
}

export function matchTerms(text, terms, opts = {}) {
  const { norm, map } = normalize(text);
  const words = wordsOf(norm);
  const used = new Set();
  const hits = [], missed = [], spans = [];
  let from = 0;
  terms.forEach((forms, i) => {
    let best = null;
    for (const form of forms) {
      const fw = normalize(form).norm.split(" ").filter(Boolean);
      const k = fw.length;
      if (!k) continue;
      const b = fw.join(" ");
      for (let w = opts.ordered ? from : 0; w + k <= words.length; w++) {
        if (best !== null && w >= best.w) break;
        let free = true;
        for (let j = w; j < w + k; j++) if (used.has(j)) free = false;
        if (!free) continue;
        const a = words.slice(w, w + k).map((x) => x.t).join(" ");
        if (formMatches(a, b)) { best = { w, k }; break; }
      }
    }
    if (!best) { missed.push(i); return; }
    hits.push(i);
    for (let j = best.w; j < best.w + best.k; j++) used.add(j);
    spans.push({ start: map[words[best.w].s], end: map[words[best.w + best.k - 1].e - 1] + 1, term: i });
    if (opts.ordered) from = best.w + best.k;
  });
  return { hits, missed, spans };
}

export function highlight(text, spans) {
  const src = String(text ?? "");
  const sorted = [...spans].sort((x, y) => x.start - y.start);
  let out = "", at = 0;
  for (const sp of sorted) {
    if (sp.start < at) continue;
    out += esc(src.slice(at, sp.start));
    out += `<mark class="hit">${esc(src.slice(sp.start, sp.end))}</mark><span class="tick" aria-label="matched">✓</span>`;
    at = sp.end;
  }
  return out + esc(src.slice(at));
}
