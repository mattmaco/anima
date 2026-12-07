# Anima Lessons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A lesson engine in Anima (stepped animated diagram → typed predictions → typed recall with a key-term check and Anki marks → discuss answers → spaced review, with stats Claude can read), plus private BIOL 3050 Test 3 lessons published as one private artifact.

**Architecture:** Pure, Node-testable ES modules (`match`, `text`, `schedule`, `store`) plus DOM modules (`player`, `app`) live in `study/lessons/runtime/`. `study/lessons/build.mjs` validates a course folder (one `lesson.mjs` + `diagram.svg` per topic) and writes a static multi-file site (index.html, course.js, runtime/*.js, style.css) that is published with the artifact server's file publish. Stats go to the artifact `db` (owner-only) with localStorage as the immediate store and fallback.

**Tech Stack:** Node 22 built-ins (`node:test`, `node:fs`, `node:http`), plain browser ES modules, hand-drawn SVG, Playwright (already installed) for one smoke test.

**Spec:** `docs/superpowers/specs/2026-12-07-anima-lessons-design.md`

## Global Constraints

- Zero runtime dependencies. Build uses Node built-ins only; the page is plain JS, CSS and SVG.
- Course content lives only under `study/local/` (git-ignored). `git status --porcelain study/local` must print nothing before every commit.
- The test is Tuesday 2026-12-08. Course lessons ship before any public work (demo, README, SKILL.md routing come after the test).
- All dates are the device's local calendar date (`YYYY-MM-DD`), never UTC; "today" is computed at the moment of each mark, not at page load.
- Marks: Again → due tomorrow and back in the sitting after three other prompts; Hard → tomorrow; Good → +2 days; Easy → +4 days. No due date after the test date. The first attempt of the day sets `due` and whether the day counts toward `goodDays`. Learned = 3 distinct `goodDays`. Hard, Good and Easy count as recalled for the sitting.
- Review: due items only, batches of 10, at most 2 discuss items per batch, interleaved across topics.
- Key-term check never selects a mark; the student always taps one of the four buttons (keys 1–4).
- Hits and misses use ✓ / ✗ and text, never colour alone. AA contrast, both themes, `prefers-reduced-motion` (no tweens, no flowing dots; steps still advance by tap), full keyboard use, tap targets ≥ 44 px.
- SVG diagrams use a 360-wide viewBox; every SVG text has a `font-size` attribute ≥ 12.
- Step captions: one sentence, about 25 words at most; inline markup only `**bold**` and `*italic*`.
- Any typed text or db value reaches the DOM via `textContent` or `esc()`.
- db declaration: `{ db: { rules: [{ path: "", read: "owner", write: "owner" }] }, user: {}, dictation: {} }`.
- Copy: no streaks, scores, red overdue counts, or pressure words. Tags render exactly as the sheets do: "worked out", "not on slides".
- Lesson content: only what the drill sheets say.

## Review Focus

1. **Blank or "I don't know" answer** → submitting empty text still reveals the model answer with every term marked missed, and marking works. (Test in Task 1 and Task 7.)
2. **Leaving mid-lesson** (closing the tab, phone locks) → reopening resumes the same phase and step. (Test in Task 7.)
3. **An evening sitting that crosses local midnight** → a mark made after midnight counts as the new day's first attempt. (Test in Task 2.)
4. **Odd characters typed** (`<b>`, quotes, `→`, Greek, emoji) → shown escaped, highlighting still lines up with the original text. (Test in Task 1.)
5. **db writes failing or never arriving** (signed out, quota, revoked) → answering and marking keep working from localStorage; pending attempts upload when db works. (Test in Task 4.)

---

### Task 1: Text helpers and key-term matcher

**Files:**
- Create: `study/lessons/runtime/text.mjs`, `study/lessons/runtime/match.mjs`
- Test: `study/test/lessons-match.test.mjs`

**Interfaces:**
- Produces:
  - `esc(s: string): string` — escapes `& < > " '`.
  - `inline(md: string): string` — `esc` then `**x**` → `<b>x</b>`, `*x*` → `<i>x</i>`.
  - `normalize(text: string): { norm: string, map: number[] }` — lowercase, NFD with combining marks removed, any char that is not a letter, digit or Greek letter becomes a space, runs of spaces collapse to one; `map[i]` is the index in the original text of `norm[i]`.
  - `matchTerms(text: string, terms: string[][], opts?: { ordered?: boolean }): { hits: number[], missed: number[], spans: { start: number, end: number, term: number }[] }` — `terms[i]` is the accepted forms of term i; spans index the ORIGINAL text.
  - `highlight(text: string, spans): string` — escaped text with each span wrapped in `<mark class="hit">…</mark><span class="tick" aria-label="matched">✓</span>`.

- [ ] **Step 1: Write the failing tests**

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { esc, inline } from "../lessons/runtime/text.mjs";
import { normalize, matchTerms, highlight } from "../lessons/runtime/match.mjs";

test("esc and inline", () => {
  assert.equal(esc(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  assert.equal(inline("A **plus** B *is* <b>"), "A <b>plus</b> B <i>is</i> &lt;b&gt;");
});
test("normalize keeps an index map", () => {
  const { norm, map } = normalize("AP3, Pistillata!");
  assert.equal(norm, "ap3 pistillata");
  assert.equal(map[4], 5);
});
test("accepted forms, case and punctuation", () => {
  const r = matchTerms("apetala3 and pi", [["AP3", "APETALA3"], ["PI", "PISTILLATA"]]);
  assert.deepEqual(r.hits, [0, 1]); assert.deepEqual(r.missed, []);
});
test("one typo allowed for forms of 5+ chars, none for short symbols", () => {
  assert.deepEqual(matchTerms("pistilata", [["PISTILLATA"]]).hits, [0]);
  assert.deepEqual(matchTerms("AP2", [["AP3"]]).missed, [0]);
  assert.deepEqual(matchTerms("stamens", [["stamen"]]).hits, [0]);
});
test("digits never tolerate a typo", () => {
  assert.deepEqual(matchTerms("whorls 1 and 3", [["whorls 1 and 2"]]).missed, [0]);
});
test("whole words only", () => {
  assert.deepEqual(matchTerms("capital", [["AP"]]).missed, [0]);
});
test("ordered terms with repeats", () => {
  const terms = [["sepal"], ["petal"], ["petal"], ["sepal"]];
  assert.deepEqual(matchTerms("sepal, petal, petal, sepal", terms, { ordered: true }).hits, [0, 1, 2, 3]);
  assert.deepEqual(matchTerms("sepal, petal, sepal", terms, { ordered: true }).missed.length > 0, true);
});
test("blank answer misses everything", () => {
  assert.deepEqual(matchTerms("", [["AP1"], ["AP2"]]), { hits: [], missed: [0, 1], spans: [] });
});
test("highlight escapes and aligns with the original text", () => {
  const text = "<b>AP3</b> → PI";
  const r = matchTerms(text, [["AP3"], ["PI"]]);
  const html = highlight(text, r.spans);
  assert.match(html, /^&lt;b&gt;<mark class="hit">AP3<\/mark>/);
  assert.match(html, /→ <mark class="hit">PI<\/mark>/);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test study/test/lessons-match.test.mjs`
Expected: FAIL, cannot find module `text.mjs`.

- [ ] **Step 3: Implement `text.mjs` and `match.mjs`**

Matcher algorithm (not determined by the tests alone):

```
words = tokens of norm with [start,end] in norm
for each term i (in order; when ordered, search only words after the previous hit's end):
  for each form f: fw = normalize(f).norm split on spaces; k = fw.length
    for each window of k consecutive words w (left to right):
      a = window joined by " ", b = fw joined by " "
      ok = a === b || (b.length >= 5 && digits(a) === digits(b) && damerauLevenshtein(a, b) <= 1)
      first ok window wins → span = [map[window start], map[window end - 1] + 1]
  unordered: a word already used by an earlier term's span cannot be reused (so repeats need repeats)
```

- [ ] **Step 4: Run to verify pass**

Run: `node --test study/test/lessons-match.test.mjs`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add study/lessons/runtime/text.mjs study/lessons/runtime/match.mjs study/test/lessons-match.test.mjs
git commit -m "lessons: key-term matcher and text helpers"
```

---

### Task 2: Schedule, sitting queue and review picker

**Files:**
- Create: `study/lessons/runtime/schedule.mjs`
- Test: `study/test/lessons-schedule.test.mjs`

**Interfaces:**
- Produces:
  - `type Mark = "again" | "hard" | "good" | "easy"`
  - `type ItemState = { due: string|null, lastMark: Mark|null, lastDay: string|null, goodDays: string[], seen: number }`
  - `localDate(d?: Date): string` — local `YYYY-MM-DD`.
  - `addDays(day: string, n: number): string`
  - `emptyState(): ItemState`
  - `applyMark(state: ItemState, mark: Mark, today: string, testDate?: string|null): ItemState` — pure, returns a new object.
  - `isDue(state, today): boolean` — `seen > 0 && due <= today`.
  - `isLearned(state): boolean` — `goodDays.length >= 3`.
  - `class Sitting { constructor(ids: string[]); current(): string|null; mark(id: string, mark: Mark): void; done(): boolean; remaining(): number }`
  - `pickReview(items: { key: string, topic: string, kind: "recall"|"discuss" }[], states: Record<string, ItemState>, today: string, opts?: { size?: number, maxDiscuss?: number }): string[]` — keys, round-robin across topics in item order.

- [ ] **Step 1: Write the failing tests**

```js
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
test("later attempts the same day do not change due or goodDays", () => {
  const a = applyMark(emptyState(), "again", "2026-12-06");
  const b = applyMark(a, "good", "2026-12-06");
  assert.equal(b.due, "2026-12-07"); assert.deepEqual(b.goodDays, []); assert.equal(b.seen, 2);
});
test("crossing midnight makes the next mark the new day's first", () => {
  const a = applyMark(emptyState(), "again", "2026-12-06");
  const b = applyMark(a, "good", "2026-12-07");
  assert.deepEqual(b.goodDays, ["2026-12-07"]); assert.equal(b.due, "2026-12-09");
});
test("learned after good or easy on three days", () => {
  let s = emptyState();
  for (const d of ["2026-12-06", "2026-12-07", "2026-12-08"]) s = applyMark(s, "good", d);
  assert.equal(isLearned(s), true);
});
test("Again returns after three others; Hard counts as recalled", () => {
  const q = new Sitting(["a", "b", "c", "d", "e"]);
  q.mark("a", "again");
  assert.deepEqual([q.current(), (q.mark("b","good"), q.current()), (q.mark("c","hard"), q.current()), (q.mark("d","easy"), q.current())], ["b", "c", "d", "a"]);
});
test("Again goes to the end when fewer than three remain", () => {
  const q = new Sitting(["a", "b"]); q.mark("a", "again");
  assert.equal(q.current(), "b"); q.mark("b", "good"); assert.equal(q.current(), "a");
  q.mark("a", "good"); assert.equal(q.done(), true);
});
test("review: due only, 10 per batch, at most 2 discuss, interleaved", () => {
  const items = [], states = {};
  for (const t of ["x", "y"]) for (let i = 0; i < 8; i++) {
    const key = `${t}.${i}`; items.push({ key, topic: t, kind: i < 3 ? "discuss" : "recall" });
    states[key] = { ...emptyState(), seen: 1, due: "2026-12-07" };
  }
  states["x.7"].due = "2026-12-09";
  const picked = pickReview(items, states, "2026-12-07");
  assert.equal(picked.length, 10);
  assert.equal(picked.filter((k) => items.find((i) => i.key === k).kind === "discuss").length, 2);
  assert.equal(picked.includes("x.7"), false);
  assert.notEqual(picked[0].split(".")[0], picked[1].split(".")[0]);
});
test("localDate is local, not UTC", () => {
  assert.equal(localDate(new Date(2026, 11, 6, 23, 30)), "2026-12-06");
});
```

- [ ] **Step 2: Run to verify failure** — `node --test study/test/lessons-schedule.test.mjs` → FAIL (module missing).
- [ ] **Step 3: Implement `schedule.mjs`.** `addDays` parses `YYYY-MM-DD` as a local date (`new Date(y, m-1, d)`), never `Date.parse`. Sitting: an array queue; Again re-inserts the id at index `min(3, queue.length)` after removing it from the front.
- [ ] **Step 4: Run to verify pass** — same command → PASS.
- [ ] **Step 5: Commit** — `git add study/lessons/runtime/schedule.mjs study/test/lessons-schedule.test.mjs && git commit -m "lessons: schedule, sitting queue and review picker"`

---

### Task 3: Lesson validator and course build

**Files:**
- Create: `study/lessons/validate.mjs`, `study/lessons/build.mjs`, `study/lessons/index.template.html`
- Create (fixture): `study/test/fixtures/lessons-course/course.mjs`, `study/test/fixtures/lessons-course/lessons/01-demo/lesson.mjs`, `.../01-demo/diagram.svg` (generic textbook content: a two-box feedback loop, 4 steps incl. 1 predict, 3 prompts incl. 1 diagram cue, 1 discuss with 2 points)
- Test: `study/test/lessons-build.test.mjs`

**Interfaces:**
- Consumes: `matchTerms` (Task 1).
- Produces:
  - Course file `course.mjs`: `export default { id: string, title: string, subtitle: string, testDate: string|null }`.
  - Lesson file `lesson.mjs` (plain data, no functions): `{ id, order, title, questions: string[], source: string, steps: Step[], prompts: Prompt[], discuss: Discuss[], states?: Record<string, Record<string, PartState>> }` where
    - `Step = { say: string, show?: string[], hide?: string[], focus?: string[], state?: string, flow?: string[], pulse?: string[], tag?: "worked-out"|"not-on-slides" } | { predict: string, terms: string[][], ordered?: boolean, then: Step }`
    - `PartState = { dx?: number, dy?: number, sx?: number, sy?: number, opacity?: number, fill?: string, hidden?: boolean }` (this replaces the spec example's `x`/`w`: transforms only, so tweens stay robust)
    - `Prompt = { id, cue: string | { part: string, ask: string }, answer: string, terms: string[][], ordered?: boolean, tag? }`
    - `Discuss = { id, ask: string, points: { text: string, terms: string[][], tag? }[] }`
  - `validateLesson(lesson, svgText: string): string[]` and `validateCourse(lessons): string[]` (duplicate lesson ids, duplicate `order`).
  - `loadCourse(dir): Promise<{ course, lessons: (lesson & { svg: string })[] }>` sorted by `order`.
  - `buildCourse(dir, outDir): Promise<void>` — throws `Error` listing every problem and writes nothing when validation fails.
  - CLI: `node study/lessons/build.mjs <courseDir> [--out <dir>]` (default `<courseDir>/out`), exit 1 on errors.
  - Output: `index.html`, `course.js` (`export default <JSON of { course, lessons }>`), `runtime/*.js` (copied from `runtime/*.mjs`, with `.mjs"` import specifiers rewritten to `.js"`), `style.css`.
  - Item keys used everywhere: `${lesson.id}.${prompt.id}` and `${lesson.id}.${discuss.id}`.

- [ ] **Step 1: Write the failing tests**

```js
test("fixture course validates and builds", async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-"));
  await buildCourse(FIXTURE, out);
  for (const f of ["index.html", "course.js", "runtime/app.js", "runtime/match.js", "style.css"]) assert.ok(existsSync(join(out, f)), f);
  assert.doesNotMatch(readFileSync(join(out, "runtime/app.js"), "utf8"), /\.mjs["']/);
});
test("reports a missing part", () => {
  const errs = validateLesson({ ...base, steps: [{ say: "x", show: ["nope"] }] }, SVG);
  assert.ok(errs.some((e) => e.includes("nope")));
});
test("reports a term that its own answer does not contain", () => {
  const errs = validateLesson({ ...base, prompts: [{ id: "p", cue: "c", answer: "AP1", terms: [["AP2"]] }] }, SVG);
  assert.ok(errs.some((e) => e.includes("p")));
});
test("reports small SVG text", () => {
  const errs = validateLesson(base, `<svg viewBox="0 0 360 300"><text font-size="10" data-part="a">x</text></svg>`);
  assert.ok(errs.some((e) => /font-size/.test(e)));
});
test("reports a prompt with no terms and duplicate ids", () => {
  const errs = validateLesson({ ...base, prompts: [{ id: "p", cue: "c", answer: "a", terms: [] }, { id: "p", cue: "c", answer: "a", terms: [["a"]] }] }, SVG);
  assert.ok(errs.some((e) => /no terms/.test(e)) && errs.some((e) => /duplicate/.test(e)));
});
test("build writes nothing on error", async () => { /* copy fixture to tmp, break a part name, expect rejects and no out dir */ });
```
(`base` and `SVG` are a minimal valid lesson and SVG defined at the top of the test file.)

- [ ] **Step 2: Run to verify failure** — `node --test study/test/lessons-build.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `validate.mjs` (part names from `data-part="…"` attributes; font sizes from `font-size="…"` attributes: each must be ≥ 12 × viewBoxWidth / 360; a term passes if `matchTerms(ownText, [term]).hits.length === 1`, own text being `answer`, `point.text`, or the predict's `then.say`), `build.mjs`, and the template (fonts: Literata 600, IBM Plex Sans 400/500/600, IBM Plex Mono 400/600 from Google Fonts; `<script type="module">import data from "./course.js"; import { boot } from "./runtime/app.js"; boot(data);</script>`). Runtime files that don't exist yet are copied when present (the test in Step 1 passes once Tasks 4–6 land; until then assert only `index.html`, `course.js`, `runtime/match.js`).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add study/lessons/validate.mjs study/lessons/build.mjs study/lessons/index.template.html study/test/fixtures/lessons-course study/test/lessons-build.test.mjs && git commit -m "lessons: lesson validator and course build"`

---

### Task 4: Store (localStorage now, db mirrored)

**Files:**
- Create: `study/lessons/runtime/store.mjs`
- Test: `study/test/lessons-store.test.mjs`

**Interfaces:**
- Consumes: `emptyState` (Task 2).
- Produces: `createStore({ courseId: string, storage: Storage-like, db?: DB|null }): Store` with
  - sync: `getState(key): ItemState`, `allStates(): Record<string, ItemState>`, `getMeta(): { testDate: string|null, theme: "auto"|"light"|"dark" }`, `getPos(lessonId): { phase: "watch"|"recall"|"discuss"|"done", step: number, queue?: string[] } | null`
  - async (local first, then db; never throw to callers): `setState(key, st)`, `setMeta(m)`, `setPos(lessonId, pos)`, `addAttempt(a: { at, course, topic, prompt, kind, typed, hits, missed, mark, ms, sitting })`
  - `attachDb(db): Promise<void>` — loads db `state/*` and `meta/settings` into local (db doc wins when its `updatedAt` is newer), then uploads pending attempts.
  - `exportJson(): string` — `{ course, exportedAt, states, attempts }`.
  - `pending(): number`
- Storage keys: `anima-lessons:<courseId>:states|meta|pos|attempts|pending`.
- db paths: `state/<key>` (key segments use only letters, digits, `.` `-` `_`), `meta/settings`, `pos/<lessonId>`, `attempts/<auto id>`. Each stored doc carries `updatedAt` (ISO). Writes to one doc are serialised (a per-path promise chain).

- [ ] **Step 1: Write the failing tests** (fake storage = Map-backed `getItem/setItem`; fake db = `{ doc(p), collection(p) }` recording calls, with a switch to reject every call with `{ code: "unavailable" }`)

```js
test("works with no db", async () => {
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.setState("l.p", { ...emptyState(), seen: 1 });
  assert.equal(s.getState("l.p").seen, 1);
  await s.addAttempt(attempt);
  assert.equal(s.pending(), 1);
  assert.match(s.exportJson(), /"attempts"/);
});
test("db failures never reach the caller and attempts stay pending", async () => {
  const db = fakeDb({ failing: true });
  const s = createStore({ courseId: "c", storage: fakeStorage(), db });
  await s.addAttempt(attempt); await s.setState("l.p", emptyState());
  assert.equal(s.pending(), 1);
});
test("attachDb uploads pending attempts and pulls newer states", async () => {
  const db = fakeDb({ docs: { "state/l.q": { ...emptyState(), seen: 4, updatedAt: "2099-01-01T00:00:00Z" } } });
  const s = createStore({ courseId: "c", storage: fakeStorage() });
  await s.addAttempt(attempt);
  await s.attachDb(db);
  assert.equal(s.pending(), 0); assert.equal(db.added("attempts").length, 1);
  assert.equal(s.getState("l.q").seen, 4);
});
test("state survives a new store on the same storage (reload)", async () => { /* setPos then new store → getPos equal */ });
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement `store.mjs`.** Attempts kept locally (all of them, for export) plus a pending list of ids not yet uploaded.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git commit -m "lessons: store with localStorage and db mirror"`

---

### Task 5: Diagram player

**Files:**
- Create: `study/lessons/runtime/player.mjs`
- Test: covered by Task 7's page test.

**Interfaces:**
- Consumes: lesson shape (Task 3).
- Produces: `createPlayer(host: HTMLElement, lesson): Player` (injects `lesson.svg` into `host`) with
  - `go(i: number): void` — renders step i cumulatively: a part is visible if some step ≤ i `show`s it and no later step ≤ i `hide`s it (parts never shown by any step are always visible); the state is the last `state` at or before i (else none); `focus`, `flow` and `pulse` come from step i only. For a predict step, `go(i)` shows the step before it; `reveal()` then applies its `then`.
  - `reveal(): void`, `index: number`, `count: number`, `isPredict(i): boolean`, `ask(part: string|null): void` (dim all but `part` and put a "?" badge on it; used by recall cues), `destroy(): void`.
  - CSS classes it sets: `.lp-hidden`, `.lp-dim`, `.lp-pulse` on `[data-part]` elements; flow dots in a `<g class="lp-flow" aria-hidden="true">`.
- Visual rules: parts transition `opacity` and `transform` over 600 ms (`transform-box: fill-box; transform-origin: center`); PartState maps to `translate(dx,dy) scale(sx,sy)`, `opacity`, `fill`; flow dots are 2–3 circles per path moving along `getPointAtLength`, one rAF loop that stops on `go()`/`destroy()` and when the page is hidden; under `prefers-reduced-motion` there are no transitions and no flow dots.

- [ ] **Step 1: Implement `player.mjs`** to the interface above.
- [ ] **Step 2: Commit** — `git commit -m "lessons: diagram step player"`

---

### Task 6: App shell, screens and style

Apply the `frontend-design:frontend-design` skill for this task's visual decisions, within the spec's palette and type (§6.6).

**Files:**
- Create: `study/lessons/runtime/app.mjs`, `study/lessons/style.css`

**Interfaces:**
- Consumes: everything above. `boot({ course, lessons })`.
- Produces: screens rendered into `<main id="app">`, with these hooks used by the page test:
  - Home: `[data-next]` (the one next-step button), `[data-lesson="<id>"]` per topic, `[data-review]`, `[data-settings]`.
  - Watch: `[data-step-caption]`, `[data-next-step]`, `[data-prev-step]`, `[data-step-count]` ("4 of 9"), predict box `[data-predict] textarea` + `[data-predict-submit]` + `[data-predict-skip]`.
  - Recall/Discuss: `[data-answer]` (input for recall, textarea for discuss), `[data-submit]`, `[data-dictate]` (hidden when dictation is null), result `[data-result]` containing `.hit`/`.miss` items, marks `[data-mark="again|hard|good|easy"]`, `[data-stop]` ("Stop here").
  - Done: `[data-done]`.
- Behaviour pinned by the spec:
  - Lesson phases watch → recall → discuss → done; position saved on every step/mark (`store.setPos`); reopening a lesson resumes.
  - Recall: Enter submits; discuss: Enter is a newline, Ctrl/Cmd+Enter submits; empty submit reveals the answer. After submit: typed answer via `highlight`, model answer with missed terms marked ✗ (`<span class="miss">✗ term</span>`), four mark buttons, keys 1–4. Marks call `applyMark(state, mark, localDate(), testDate)`, `store.addAttempt` (with `ms` from the prompt shown to submit) and the `Sitting`.
  - Recall cue with `{ part, ask }` calls `player.ask(part)` on a copy of the diagram at its last step.
  - Discuss result: each point as a checklist row, ✓ when all its terms hit, else ✗ with the missed terms.
  - Review: `pickReview` over all lessons' prompts and discuss items; each item renders like its recall/discuss card; after 10: "One more batch" / "Done".
  - Home next-step card picks: a lesson in progress → resume it; else due reviews → "N reviews ready"; else the first lesson not started (by `order`).
  - Settings (a `<dialog>`): test date (prefilled from `course.testDate`, stored via `setMeta`), theme (auto/light/dark), "Export my answers" (downloads `exportJson()` as `<courseId>-answers.json` via a Blob link).
  - Capabilities: `globalThis.claude?.use` may be absent; `use("db")` and `use("dictation")` resolve null after up to 10 s — the app renders immediately from localStorage and calls `store.attachDb(db)` when db arrives. Dictation: `d.start()` called directly in the click handler; `onFinal` appends to the answer, `onPartial` shows a live preview; `not_granted` hides the button for the visit.
  - Layout: one column under 760 px (diagram, then caption/controls); two columns at ≥ 960 px (diagram left, text right). The diagram stays at most 46vh tall on phones while answering; the answer box does not autofocus on touch devices.

- [ ] **Step 1: Implement `app.mjs` and `style.css`.**
- [ ] **Step 2: Build the fixture course and open it** — `node study/lessons/build.mjs study/test/fixtures/lessons-course --out /tmp/claude-0/s/536526170742/scratchpad/fixture-out` → exit 0.
- [ ] **Step 3: Commit** — `git commit -m "lessons: app screens and style"`

---

### Task 7: Page smoke test

**Files:**
- Create: `study/test/lessons-page.test.mjs`

**Interfaces:**
- Consumes: `buildCourse` (Task 3), `playwright` from `study/test/page-helpers.mjs`; serves the build with `node:http` (ES modules do not load from `file://`).

- [ ] **Step 1: Write the test** (skips when Playwright is missing, like the other page tests)

```js
test("lesson smoke: watch, predict, recall, mark, resume", { skip: !playwright }, async () => {
  // build fixture → serve → open at 390x844
  // home: click [data-next]; step count reads "1 of N"; ArrowRight advances; [data-prev-step] goes back
  // at the predict step: type "wrong", submit → caption shows then.say
  // advance into recall: press Enter with empty [data-answer] → [data-result] shows only .miss items
  // press "1" (again) → after three more prompts (fixture has 3 prompts, so it returns at the end) the same cue reappears
  // reload page → reopening the lesson resumes in recall on the same cue
  // type "<b>x</b>" and submit → [data-result] contains the literal text "<b>x</b>"
  // every svg text has getBoundingClientRect().height >= 12 at 390 px; no pageerror events
});
```

- [ ] **Step 2: Run** — `node --test study/test/lessons-page.test.mjs` → PASS (fix app bugs until it does).
- [ ] **Step 3: Run the whole lessons suite** — `node --test "study/test/lessons-*.test.mjs"` → all pass; `node --test "study/test/*.test.mjs"` → existing tests still pass.
- [ ] **Step 4: Commit** — `git commit -m "lessons: page smoke test"`

---

### Task 8: BIOL 3050 increment 1 (ABC/ABCE, CLAVATA–WUSCHEL) and first publish

**Files (all git-ignored):**
- Create: `study/local/biol3050/sheets.txt` (`pdftotext -layout <uploaded PDF> study/local/biol3050/sheets.txt`)
- Create: `study/local/biol3050/course.mjs` — `{ id: "biol3050-t3", title: "BIOL 3050 · Test 3", subtitle: "Diagram lessons from the drill sheets", testDate: "2026-12-08" }`
- Create: `study/local/biol3050/lessons/01-abce/{lesson.mjs, diagram.svg}` (sheet: Q21 + Q22, PDF pp. 1–2)
- Create: `study/local/biol3050/lessons/02-clv-wus/{lesson.mjs, diagram.svg}` (sheet: Q18 + Q19, PDF pp. 3–4)

**Authoring rules (every topic, this task and Tasks 9–18):**
- Steps (8–12) walk the sheet's answer script in order, one script line → one step, each with one visible diagram change; the sheet's "diagram to draw" is the end state of Watch.
- Predict steps: 3–5 from the sheet's "mutants and what-ifs"; `then.state` animates the mutant.
- Prompts: every drill line (left column → `cue`, right column → `answer`), plus 1–3 `{ part, ask }` diagram cues for the parts the sheet asks the student to draw.
- Discuss: one per exam question on the sheet; `points` are the answer-script lines.
- Terms: 1–4 per prompt, the bolded words of the sheet where possible; gene symbols with their full names as extra forms.
- Tags: "worked out" and "not on slides" carried over exactly where the sheet has them. "Not on slides" lines are shown but never used as prompts.
- `source`: sheet title and chunks as printed on the sheet.

- [ ] **Step 1: Extract the sheets and write the two lessons and diagrams.**
- [ ] **Step 2: Build** — `node study/lessons/build.mjs study/local/biol3050` → exit 0.
- [ ] **Step 3: Look once** — Playwright contact sheet (scratchpad) of home, a watch step, a predict reveal, a recall result and a discuss result, at 390 px and 1280 px, light and dark. Fix collisions or clipped text.
- [ ] **Step 4: Privacy check** — `git status --porcelain study/local` → no output.
- [ ] **Step 5: Publish** — artifact server file publish of every file in `study/local/biol3050/out/` (paths as built) to a new artifact titled "BIOL 3050 Diagram Lessons", icon "book"; then declare `{ db: { rules: [{ path: "", read: "owner", write: "owner" }] }, user: {}, dictation: {} }`.
- [ ] **Step 6: Verify stats access** — db write `meta/probe` `{ ok: true }` with the artifact db tool, read it back with db get, then delete it.
- [ ] **Step 7: Send the link to the student.**

---

### Tasks 9–18: The other ten topics (one task each, republish after each)

Same authoring rules, build, look-once (two widths, one theme each), privacy check, and republish (file publish to the same artifact with its current version) as Task 8. Order and sheet pages:

| Task | Folder | Sheet (exam questions) | PDF pages |
|---|---|---|---|
| 9 | `03-stomata` | Stomatal development (Q34, Q27, Q28) | 5–6 |
| 10 | `04-axes` | The seedling's two axes (Q6, Q7) | 12–13 |
| 11 | `05-shr-scr` | SHORTROOT moves; SCARECROW answers (Q20) | 7–8 |
| 12 | `06-mp-shr-stm` | What MP, SHR and STM control (Q8) | 9 |
| 13 | `07-flowering` | The switch to flowering; floral vs vegetative meristems (Q41, Q11) | 16–17 |
| 14 | `08-auxin` | Auxin in branching, root meristems, lateral roots (Q23, Q29, Q30) | 18–19 |
| 15 | `09-hairs-trichomes` | Root hairs vs trichomes; position decides fate (Q26, Q35) | 14–15 |
| 16 | `10-si-fertilization` | Self-incompatibility, tube guidance, double fertilization (Q12) | 10–11 |
| 17 | `11-imprinting` | Genomic imprinting and endosperm (Q39, Q40) | 20–21 |
| 18 | `12-antagonists` | Antagonistic pairs and asymmetric divisions (Q25, Q36) | 22–23 |

(The PDF has 12 sheets, not 11 as said in brainstorming.)

---

### After the test (not before)

Public demo lesson in `examples/study-lesson-<topic>/`, `study/lessons/README.md` (lesson format, step verbs, stats schema, reading stats as Claude with the db tools), a "Lessons" section in `references/study.md`, SKILL.md routing, CHANGELOG entry, and the rest of the page suite from the spec §6.9.
