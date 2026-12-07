import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../lessons/runtime/store.mjs";
import { emptyState } from "../lessons/runtime/schedule.mjs";

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

// A stand-in for the artifact db: documents in a Map, every call async, optionally failing.
function fakeDb({ failing = false, docs = {} } = {}) {
  const store = new Map(Object.entries(docs));
  const adds = [];
  const fail = () => Promise.reject({ code: "unavailable", message: "down" });
  const snap = (path) => ({ id: path.split("/").pop(), exists: store.has(path), data: () => store.get(path) });
  const docRef = (path) => ({
    path,
    get: () => (failing ? fail() : Promise.resolve(snap(path))),
    set: (data) => (failing ? fail() : (store.set(path, data), Promise.resolve())),
  });
  const db = {
    doc: (path) => docRef(path),
    collection: (col) => ({
      doc: (id = `auto${adds.length}`) => docRef(`${col}/${id}`),
      add: (data) => (failing ? fail() : (adds.push({ col, data }), Promise.resolve(docRef(`${col}/a${adds.length}`)))),
      get: () => failing ? fail() : Promise.resolve({
        docs: [...store.keys()].filter((p) => p.startsWith(`${col}/`) && p.split("/").length === 2).map(snap),
      }),
    }),
    added: (col) => adds.filter((a) => a.col === col),
    raw: store,
  };
  return db;
}

const attempt = { at: "2026-12-06T20:40:00.000Z", course: "c", topic: "abce", prompt: "a-class", kind: "recall", typed: "AP1", hits: [0], missed: [1], mark: "good", ms: 4200, sitting: "s1" };

test("works with no db", async () => {
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.setState("l.p", { ...emptyState(), seen: 1 });
  assert.equal(s.getState("l.p").seen, 1);
  assert.deepEqual(s.getState("l.q"), emptyState());
  await s.addAttempt(attempt);
  assert.equal(s.pending(), 1);
  const exported = JSON.parse(s.exportJson());
  assert.equal(exported.attempts.length, 1);
  assert.equal(exported.states["l.p"].seen, 1);
});

test("db failures never reach the caller and attempts stay pending", async () => {
  const s = createStore({ courseId: "c", storage: fakeStorage(), db: fakeDb({ failing: true }) });
  await s.addAttempt(attempt);
  await s.setState("l.p", emptyState());
  await s.setMeta({ testDate: "2026-12-08" });
  assert.equal(s.pending(), 1);
  assert.equal(s.getMeta().testDate, "2026-12-08");
});

test("attachDb uploads pending attempts and pulls newer states", async () => {
  const db = fakeDb({ docs: { "state/l.q": { ...emptyState(), seen: 4, updatedAt: "2099-01-01T00:00:00Z" } } });
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.addAttempt(attempt);
  await s.attachDb(db);
  assert.equal(s.pending(), 0);
  const uploaded = [...db.raw.entries()].filter(([k]) => k.startsWith("attempts/"));
  assert.equal(uploaded.length, 1);
  assert.equal(uploaded[0][1].prompt, "a-class");
  assert.equal(s.getState("l.q").seen, 4);
});

test("local state newer than db is kept and pushed", async () => {
  const db = fakeDb({ docs: { "state/l.p": { ...emptyState(), seen: 1, updatedAt: "2000-01-01T00:00:00Z" } } });
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.setState("l.p", { ...emptyState(), seen: 3 });
  await s.attachDb(db);
  assert.equal(s.getState("l.p").seen, 3);
  assert.equal(db.raw.get("state/l.p").seen, 3);
});

test("writes after attachDb go to the db", async () => {
  const db = fakeDb();
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.attachDb(db);
  await s.setState("l.p", { ...emptyState(), seen: 2 });
  await s.setPos("abce", { phase: "recall", step: 0, queue: ["a"] });
  await s.addAttempt(attempt);
  assert.equal(db.raw.get("state/l.p").seen, 2);
  assert.equal(db.raw.get("pos/abce").phase, "recall");
  assert.equal([...db.raw.keys()].filter((k) => k.startsWith("attempts/")).length, 1);
  assert.equal(s.pending(), 0);
});

test("a retried upload does not duplicate an attempt", async () => {
  const db = fakeDb();
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.addAttempt(attempt);
  await s.attachDb(db);
  await s.attachDb(db);
  assert.equal([...db.raw.keys()].filter((k) => k.startsWith("attempts/")).length, 1);
});

test("state survives a new store on the same storage (reload)", async () => {
  const storage = fakeStorage();
  const a = createStore({ courseId: "c", storage });
  await a.setPos("abce", { phase: "recall", step: 3, queue: ["x", "y"] });
  await a.setState("abce.x", { ...emptyState(), seen: 1 });
  const b = createStore({ courseId: "c", storage });
  assert.deepEqual(b.getPos("abce"), { phase: "recall", step: 3, queue: ["x", "y"] });
  assert.equal(b.getState("abce.x").seen, 1);
  assert.equal(b.getPos("other"), null);
});

test("courses do not share storage", async () => {
  const storage = fakeStorage();
  await createStore({ courseId: "a", storage }).setState("k", { ...emptyState(), seen: 5 });
  assert.equal(createStore({ courseId: "b", storage }).getState("k").seen, 0);
});

test("notes: saved locally, mirrored to the db, cleared, and kept across a reload", async () => {
  const storage = fakeStorage();
  const db = fakeDb();
  const s = createStore({ courseId: "c", storage, db });
  const n = await s.addNote({ text: "Why does SCR trap SHR?", topic: "shr-scr", where: "step 10", about: "SHR and SCR, step 10", seen: "SCR binds SHR" });
  assert.equal(typeof n.id, "string");
  assert.deepEqual(s.notes().map((x) => x.text), ["Why does SCR trap SHR?"]);
  assert.equal(db.raw.get(`notes/${n.id}`).text, "Why does SCR trap SHR?");
  assert.equal(db.raw.get(`notes/${n.id}`).done, false);
  await s.addNote({ text: "  ", topic: "", where: "", about: "" });
  assert.equal(s.notes().length, 1, "a blank note is not saved");

  const again = createStore({ courseId: "c", storage });
  assert.equal(again.notes().length, 1);
  await s.clearNote(n.id);
  assert.equal(s.notes().length, 0);
  assert.equal(db.raw.get(`notes/${n.id}`).done, true);
  assert.equal(JSON.parse(s.exportJson()).notes.length, 1, "the export keeps cleared notes");
});

test("notes: a note cleared in the db stays cleared here, and offline notes upload on attach", async () => {
  const storage = fakeStorage();
  const s = createStore({ courseId: "c", storage });
  const a = await s.addNote({ text: "offline question", topic: "abce", where: "home", about: "" });
  const db = fakeDb({ docs: { "notes/x1": { id: "x1", text: "answered elsewhere", done: true, at: "2026-12-07T01:00:00.000Z", updatedAt: "2026-12-07T02:00:00.000Z" } } });
  await s.attachDb(db);
  assert.equal(db.raw.get(`notes/${a.id}`).text, "offline question");
  assert.deepEqual(s.notes().map((x) => x.text), ["offline question"]);
});

test("reset clears marks and place, keeps answers, and is not undone by an older db copy", async () => {
  const storage = fakeStorage();
  const s = createStore({ courseId: "c", storage });
  await s.setState("l.p", { ...emptyState(), seen: 3, due: "2026-12-08", goodDays: ["2026-12-07"] });
  await s.setState("m.q", { ...emptyState(), seen: 1 });
  await s.setPos("l", { phase: "recall", step: 0, queue: ["p"] });
  await s.addAttempt(attempt);
  await s.reset({ keys: ["l.p"], lessons: ["l"] });
  assert.deepEqual(s.getState("l.p"), emptyState());
  assert.equal(s.getPos("l"), null);
  assert.equal(s.getState("m.q").seen, 1, "other topics are untouched");
  assert.equal(JSON.parse(s.exportJson()).attempts.length, 1, "past answers stay");

  const db = fakeDb({ docs: {
    "state/l.p": { ...emptyState(), seen: 3, updatedAt: "2000-01-01T00:00:00Z" },
    "pos/l": { phase: "recall", step: 0, updatedAt: "2000-01-01T00:00:00Z" },
  } });
  const again = createStore({ courseId: "c", storage });
  await again.attachDb(db);
  assert.deepEqual(again.getState("l.p"), emptyState());
  assert.equal(again.getPos("l"), null);
  assert.equal(db.raw.get("state/l.p").seen, 0, "the reset reaches the db");
  assert.equal(db.raw.get("pos/l").cleared, true);
});
