import { test } from "node:test";
import assert from "node:assert/strict";
import { localDate, addDays, emptyState, applyMark, isDue, isLearned, Sitting, pickReview } from "../lessons/runtime/schedule.mjs";

test("intervals from the first attempt of the day", () => {
  const s0 = emptyState();
  assert.equal(applyMark(s0, "again", "2026-12-06").due, "2026-12-07");
  assert.equal(applyMark(s0, "hard", "2026-12-06").due, "2026-12-07");
  assert.equal(applyMark(s0, "good", "2026-12-06").due, "2026-12-08");
  assert.equal(applyMark(s0, "easy", "2026-12-06").due, "2026-12-10");
});

test("never due after the test date", () => {
  assert.equal(applyMark(emptyState(), "easy", "2026-12-06", "2026-12-08").due, "2026-12-08");
});

test("a mark made on the test day itself leaves the item off today's due list", () => {
  const s = applyMark(emptyState(), "good", "2026-12-08", "2026-12-08");
  assert.equal(s.due, "2026-12-10");
  assert.equal(isDue(s, "2026-12-08"), false);
});

test("no cap once the test date has passed", () => {
  assert.equal(applyMark(emptyState(), "good", "2026-12-10", "2026-12-08").due, "2026-12-12");
});

test("later attempts the same day do not change due or goodDays", () => {
  const a = applyMark(emptyState(), "again", "2026-12-06");
  const b = applyMark(a, "good", "2026-12-06");
  assert.equal(b.due, "2026-12-07");
  assert.deepEqual(b.goodDays, []);
  assert.equal(b.seen, 2);
  assert.equal(b.lastMark, "good");
});

test("crossing midnight makes the next mark the new day's first", () => {
  const a = applyMark(emptyState(), "again", "2026-12-06");
  const b = applyMark(a, "good", "2026-12-07");
  assert.deepEqual(b.goodDays, ["2026-12-07"]);
  assert.equal(b.due, "2026-12-09");
});

test("applyMark does not mutate its input", () => {
  const s = emptyState();
  applyMark(s, "good", "2026-12-06");
  assert.deepEqual(s, emptyState());
});

test("learned after good or easy on three days", () => {
  let s = emptyState();
  for (const d of ["2026-12-06", "2026-12-07"]) s = applyMark(s, "good", d);
  assert.equal(isLearned(s), false);
  s = applyMark(s, "easy", "2026-12-08");
  assert.equal(isLearned(s), true);
});

test("isDue only for seen items on or after their due date", () => {
  assert.equal(isDue(emptyState(), "2026-12-07"), false);
  const s = applyMark(emptyState(), "hard", "2026-12-06");
  assert.equal(isDue(s, "2026-12-06"), false);
  assert.equal(isDue(s, "2026-12-07"), true);
});

test("Again returns after three others; Hard counts as recalled", () => {
  const q = new Sitting(["a", "b", "c", "d", "e"]);
  q.mark("a", "again");
  const seen = [q.current()];
  q.mark("b", "good"); seen.push(q.current());
  q.mark("c", "hard"); seen.push(q.current());
  q.mark("d", "easy"); seen.push(q.current());
  assert.deepEqual(seen, ["b", "c", "d", "a"]);
});

test("Again goes to the end when fewer than three remain", () => {
  const q = new Sitting(["a", "b"]);
  q.mark("a", "again");
  assert.equal(q.current(), "b");
  q.mark("b", "good");
  assert.equal(q.current(), "a");
  assert.equal(q.done(), false);
  q.mark("a", "good");
  assert.equal(q.done(), true);
  assert.equal(q.current(), null);
});

test("Sitting round-trips through its queue", () => {
  const q = new Sitting(["a", "b", "c"]);
  q.mark("a", "again");
  const r = new Sitting(q.queue);
  assert.equal(r.current(), "b");
  assert.equal(r.remaining(), 3);
});

test("review: due only, 10 per batch, at most 2 discuss, interleaved", () => {
  const items = [], states = {};
  for (const t of ["x", "y"]) for (let i = 0; i < 8; i++) {
    const key = `${t}.${i}`;
    items.push({ key, topic: t, kind: i < 3 ? "discuss" : "recall" });
    states[key] = { ...emptyState(), seen: 1, due: "2026-12-07" };
  }
  states["x.7"].due = "2026-12-09";
  const picked = pickReview(items, states, "2026-12-07");
  const kind = (k) => items.find((i) => i.key === k).kind;
  assert.equal(picked.length, 10);
  assert.equal(picked.filter((k) => kind(k) === "discuss").length, 2);
  assert.equal(picked.includes("x.7"), false);
  assert.notEqual(picked[0].split(".")[0], picked[1].split(".")[0]);
});

test("review skips items never seen", () => {
  const items = [{ key: "x.0", topic: "x", kind: "recall" }];
  assert.deepEqual(pickReview(items, {}, "2026-12-07"), []);
});

test("localDate is local, not UTC; addDays crosses months", () => {
  assert.equal(localDate(new Date(2026, 11, 6, 23, 30)), "2026-12-06");
  assert.equal(addDays("2026-12-30", 4), "2027-01-03");
});
