// Progress and answers. localStorage is written first and read synchronously; the artifact db,
// when it arrives, mirrors it so Claude can read the answers later. db errors never reach callers.
import { emptyState } from "./schedule.mjs";

const now = () => new Date().toISOString();
const strip = (o) => { if (!o) return o; const { updatedAt, ...rest } = o; return rest; };
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function createStore({ courseId, storage, db = null }) {
  const prefix = `anima-lessons:${courseId}:`;
  const read = (k, fallback) => {
    try { const v = storage?.getItem(prefix + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  };
  const write = (k, v) => { try { storage?.setItem(prefix + k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

  let states = read("states", {});
  let meta = read("meta", {});
  let pos = read("pos", {});
  let attempts = read("attempts", []);
  let pending = read("pending", []);
  let notes = read("notes", {});
  let remote = db;
  const chains = new Map();

  // One write at a time per document; failures are swallowed (local copy stays authoritative).
  function push(path, body) {
    if (!remote) return Promise.resolve(false);
    const target = remote;
    const prev = chains.get(path) ?? Promise.resolve();
    const next = prev.then(() => target.doc(path).set(body)).then(() => true, () => false);
    chains.set(path, next);
    return next;
  }

  async function flush() {
    if (!remote) return;
    for (const id of [...pending]) {
      const a = attempts.find((x) => x.id === id);
      if (!a) { pending = pending.filter((x) => x !== id); continue; }
      if (await push(`attempts/${id}`, a)) pending = pending.filter((x) => x !== id);
    }
    write("pending", pending);
  }

  async function pull(collection, local, save) {
    let snap;
    try { snap = await remote.collection(collection).get(); } catch { return; }
    const seen = new Set();
    for (const d of snap.docs) {
      seen.add(d.id);
      const body = d.data();
      const mine = local[d.id];
      if (!mine || (body?.updatedAt ?? "") > (mine.updatedAt ?? "")) local[d.id] = body;
      else if ((mine.updatedAt ?? "") > (body?.updatedAt ?? "")) await push(`${collection}/${d.id}`, mine);
    }
    for (const [id, body] of Object.entries(local)) if (!seen.has(id)) await push(`${collection}/${id}`, body);
    save();
  }

  return {
    getState: (key) => ({ ...emptyState(), ...strip(states[key]) }),
    allStates: () => Object.fromEntries(Object.entries(states).map(([k, v]) => [k, { ...emptyState(), ...strip(v) }])),
    getMeta: () => ({ testDate: null, theme: "auto", ...strip(meta) }),
    getPos: (lessonId) => (pos[lessonId] && !pos[lessonId].cleared ? strip(pos[lessonId]) : null),
    pending: () => pending.length,

    async setState(key, st) {
      states[key] = { ...st, updatedAt: now() };
      write("states", states);
      await push(`state/${key}`, states[key]);
    },
    async setMeta(m) {
      meta = { ...meta, ...m, updatedAt: now() };
      write("meta", meta);
      await push("meta/settings", meta);
    },
    async setPos(lessonId, p) {
      pos[lessonId] = { ...p, updatedAt: now() };
      write("pos", pos);
      await push(`pos/${lessonId}`, pos[lessonId]);
    },
    // Start over: marks and place go back to new. Written as newer records, not deleted, so an older
    // db copy cannot bring them back. Attempts and notes are kept.
    async reset({ keys = [], lessons = [] }) {
      const at = now();
      for (const k of keys) states[k] = { ...emptyState(), updatedAt: at };
      for (const id of lessons) pos[id] = { cleared: true, updatedAt: at };
      write("states", states);
      write("pos", pos);
      await Promise.all([
        ...keys.map((k) => push(`state/${k}`, states[k])),
        ...lessons.map((id) => push(`pos/${id}`, pos[id])),
      ]);
    },
    // Questions the student wants Claude to explain later. Cleared notes stay in the record, marked done.
    notes: () => Object.values(notes).filter((n) => !n.done).map(strip).sort((a, b) => (a.at < b.at ? -1 : 1)),
    async addNote({ text, topic = "", where = "", about = "", seen = "" }) {
      if (!String(text ?? "").trim()) return null;
      const at = now();
      const rec = { id: newId(), text: String(text).trim(), course: courseId, topic, where, about, seen, at, done: false, updatedAt: at };
      notes[rec.id] = rec;
      write("notes", notes);
      await push(`notes/${rec.id}`, rec);
      return strip(rec);
    },
    async clearNote(id) {
      if (!notes[id]) return;
      notes[id] = { ...notes[id], done: true, updatedAt: now() };
      write("notes", notes);
      await push(`notes/${id}`, notes[id]);
    },
    async addAttempt(a) {
      const rec = { ...a, id: newId() };
      attempts.push(rec);
      pending.push(rec.id);
      write("attempts", attempts);
      write("pending", pending);
      await flush();
    },
    async attachDb(next) {
      remote = next;
      if (!remote) return;
      await pull("state", states, () => write("states", states));
      await pull("pos", pos, () => write("pos", pos));
      await pull("notes", notes, () => write("notes", notes));
      try {
        const m = await remote.doc("meta/settings").get();
        const body = m.exists ? m.data() : null;
        if (body && (body.updatedAt ?? "") > (meta.updatedAt ?? "")) { meta = body; write("meta", meta); }
        else if (meta.updatedAt) await push("meta/settings", meta);
      } catch { /* keep local */ }
      await flush();
    },
    exportJson() {
      return JSON.stringify({ course: courseId, exportedAt: now(), states: this.allStates(), attempts, notes: Object.values(notes).map(strip) }, null, 2);
    },
  };
}
