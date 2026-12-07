// Marks, due dates and the in-sitting queue. Dates are local calendar days, "YYYY-MM-DD".
const STEP = { again: 1, hard: 1, good: 2, easy: 4 };
const pad = (n) => String(n).padStart(2, "0");

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

export function emptyState() {
  return { due: null, lastMark: null, lastDay: null, goodDays: [], seen: 0 };
}

// The first attempt of a day sets the due date and whether the day counts toward "learned".
export function applyMark(state, mark, today, testDate = null) {
  const next = { ...emptyState(), ...state, goodDays: [...(state?.goodDays ?? [])] };
  const first = next.lastDay !== today;
  if (first) {
    let due = addDays(today, STEP[mark]);
    // Before the test, nothing is due after test morning; on the day itself a mark clears the item.
    if (testDate && today < testDate && due > testDate) due = testDate;
    next.due = due;
    if ((mark === "good" || mark === "easy") && !next.goodDays.includes(today)) next.goodDays.push(today);
  }
  next.lastMark = mark;
  next.lastDay = today;
  next.seen += 1;
  return next;
}

export const isDue = (state, today) => !!state && state.seen > 0 && !!state.due && state.due <= today;
export const isLearned = (state) => (state?.goodDays?.length ?? 0) >= 3;

// Retrieval to criterion: Again comes back after three other items; any other mark is recalled.
export class Sitting {
  constructor(ids) { this.queue = [...ids]; }
  current() { return this.queue[0] ?? null; }
  remaining() { return this.queue.length; }
  done() { return this.queue.length === 0; }
  mark(id, mark) {
    const at = this.queue.indexOf(id);
    if (at < 0) return;
    this.queue.splice(at, 1);
    if (mark === "again") this.queue.splice(Math.min(3, this.queue.length), 0, id);
  }
}

// Due items, round-robin across topics, capped per batch and for long answers.
export function pickReview(items, states, today, { size = 10, maxDiscuss = 2 } = {}) {
  const byTopic = new Map();
  for (const it of items) {
    if (!isDue(states[it.key], today)) continue;
    if (!byTopic.has(it.topic)) byTopic.set(it.topic, []);
    byTopic.get(it.topic).push(it);
  }
  const lanes = [...byTopic.values()];
  const out = [];
  let discuss = 0;
  while (out.length < size && lanes.some((l) => l.length)) {
    for (const lane of lanes) {
      if (out.length >= size) break;
      while (lane.length) {
        const it = lane.shift();
        if (it.kind === "discuss") {
          if (discuss >= maxDiscuss) continue;
          discuss++;
        }
        out.push(it.key);
        break;
      }
    }
  }
  return out;
}
