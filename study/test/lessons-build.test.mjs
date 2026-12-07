import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateLesson, validateCourse } from "../lessons/validate.mjs";
import { buildCourse, loadCourse } from "../lessons/build.mjs";

const FIXTURE = new URL("./fixtures/lessons-course", import.meta.url).pathname;
const SVG = `<svg viewBox="0 0 360 300"><g data-part="a"><text font-size="14">A</text></g><path data-part="b" d="M0 0L10 10"/></svg>`;
const base = {
  id: "t", order: 1, title: "T", questions: ["Q1"], source: "S",
  steps: [{ say: "x", show: ["a"] }],
  prompts: [{ id: "p", cue: "c", answer: "AP1 here", terms: [["AP1"]] }],
  discuss: [{ id: "d", ask: "Why?", points: [{ text: "Because AP1.", terms: [["AP1"]] }] }],
};

test("a minimal lesson is valid", () => {
  assert.deepEqual(validateLesson(base, SVG), []);
});

test("reports a missing part", () => {
  const errs = validateLesson({ ...base, steps: [{ say: "x", show: ["nope"] }] }, SVG);
  assert.ok(errs.some((e) => e.includes("nope")), errs.join("\n"));
});

test("reports a missing part in a cue, a state and a predict's then", () => {
  const lesson = {
    ...base,
    states: { s: { ghost: { opacity: 0 } } },
    steps: [{ predict: "?", terms: [["x"]], then: { say: "x", focus: ["phantom"] } }],
    prompts: [{ id: "p", cue: { part: "missing", ask: "?" }, answer: "AP1", terms: [["AP1"]] }],
  };
  const errs = validateLesson(lesson, SVG).join("\n");
  for (const name of ["ghost", "phantom", "missing"]) assert.match(errs, new RegExp(name));
});

test("reports an unknown state", () => {
  const errs = validateLesson({ ...base, steps: [{ say: "x", state: "nowhere" }] }, SVG);
  assert.ok(errs.some((e) => e.includes("nowhere")));
});

test("reports a term that its own answer does not contain", () => {
  const errs = validateLesson({ ...base, prompts: [{ id: "p", cue: "c", answer: "AP1", terms: [["AP2"]] }] }, SVG);
  assert.ok(errs.some((e) => e.includes("p") && e.includes("AP2")), errs.join("\n"));
});

test("reports small SVG text", () => {
  const errs = validateLesson(base, `<svg viewBox="0 0 360 300"><text font-size="10" data-part="a">x</text></svg>`);
  assert.ok(errs.some((e) => /font-size/.test(e)));
});

test("scales the font-size floor with the viewBox width", () => {
  const svg = `<svg viewBox="0 0 720 600"><text font-size="20" data-part="a">x</text></svg>`;
  assert.ok(validateLesson(base, svg).some((e) => /font-size/.test(e)));
});

test("reports a prompt with no terms and duplicate ids", () => {
  const errs = validateLesson({ ...base, prompts: [{ id: "p", cue: "c", answer: "a", terms: [] }, { id: "p", cue: "c", answer: "a", terms: [["a"]] }] }, SVG);
  assert.ok(errs.some((e) => /no terms/.test(e)), errs.join("\n"));
  assert.ok(errs.some((e) => /duplicate/.test(e)), errs.join("\n"));
});

test("reports missing fields and a bad tag", () => {
  const errs = validateLesson({ ...base, title: undefined, steps: [{ say: "x", tag: "stated" }] }, SVG).join("\n");
  assert.match(errs, /title/);
  assert.match(errs, /tag/);
});

test("textbook is a tag for a lesson, a step, a prompt and a point; a lesson's tag is checked too", () => {
  const lesson = {
    ...base, tag: "textbook",
    steps: [{ say: "x", tag: "textbook" }],
    prompts: [{ ...base.prompts[0], tag: "textbook" }],
    discuss: [{ id: "d", ask: "Why?", points: [{ text: "Because AP1.", terms: [["AP1"]], tag: "textbook" }] }],
  };
  assert.deepEqual(validateLesson(lesson, SVG), []);
  assert.match(validateLesson({ ...base, tag: "slides" }, SVG).join("\n"), /lesson: unknown tag "slides"/);
});

test("course: duplicate lesson ids and orders", () => {
  const errs = validateCourse([{ id: "a", order: 1 }, { id: "a", order: 1 }]);
  assert.equal(errs.length, 2);
});

test("fixture course validates and builds", async () => {
  const { lessons } = await loadCourse(FIXTURE);
  assert.equal(lessons.length, 1);
  assert.match(lessons[0].svg, /data-part="beta"/);
  const out = mkdtempSync(join(tmpdir(), "lessons-"));
  await buildCourse(FIXTURE, out);
  for (const f of ["index.html", "course.js", "runtime/app.js", "runtime/player.js", "runtime/store.js", "runtime/match.js", "runtime/text.js", "runtime/schedule.js", "style.css"]) {
    assert.ok(existsSync(join(out, f)), f);
  }
  assert.doesNotMatch(readFileSync(join(out, "runtime/match.js"), "utf8"), /\.mjs["']/);
  const data = readFileSync(join(out, "course.js"), "utf8");
  assert.match(data, /^export default /);
  assert.match(readFileSync(join(out, "index.html"), "utf8"), /<title>Demo course<\/title>/);
});

test("build writes nothing on error", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lessons-bad-"));
  cpSync(FIXTURE, dir, { recursive: true });
  const file = join(dir, "lessons/01-demo/lesson.mjs");
  writeFileSync(file, readFileSync(file, "utf8").replace('show: ["blood"]', 'show: ["bloood"]'));
  const out = join(dir, "out");
  await assert.rejects(buildCourse(dir, out), /bloood/);
  assert.equal(existsSync(out), false);
});

test("reports a cue mask naming a missing part", () => {
  const errs = validateLesson({ ...base, prompts: [{ id: "p", cue: { part: "a", ask: "?", mask: ["gone"] }, answer: "AP1", terms: [["AP1"]] }] }, SVG);
  assert.ok(errs.some((e) => e.includes("gone")), errs.join("\n"));
});

test("a not-on-slides discuss point needs no terms; other points still do", () => {
  const ok = { ...base, discuss: [{ id: "d", ask: "Why?", points: [{ text: "Because AP1.", terms: [["AP1"]] }, { text: "The slides do not say.", tag: "not-on-slides" }] }] };
  assert.deepEqual(validateLesson(ok, SVG), []);
  const bad = { ...base, discuss: [{ id: "d", ask: "Why?", points: [{ text: "The slides do not say." }] }] };
  assert.ok(validateLesson(bad, SVG).some((e) => /no terms/.test(e)));
});

test("a predict's own state and parts are checked (they set the picture before the reveal)", () => {
  const lesson = { ...base, steps: [{ predict: "?", state: "nowhere", show: ["ghost"], terms: [["x"]], then: { say: "x" } }] };
  const errs = validateLesson(lesson, SVG).join("\n");
  assert.match(errs, /nowhere/);
  assert.match(errs, /ghost/);
});

test("a lesson's rest state must be one of its states", () => {
  const errs = validateLesson({ ...base, rest: "calm" }, SVG);
  assert.ok(errs.some((e) => /rest/.test(e) && /calm/.test(e)), errs.join("\n"));
  assert.deepEqual(validateLesson({ ...base, states: { calm: {} }, rest: "calm" }, SVG), []);
});

test("an exam question's guide is a list of short cues to cover", () => {
  const withGuide = (guide) => ({ ...base, discuss: [{ id: "d", ask: "Why?", guide, points: [{ text: "Because AP1.", terms: [["AP1"]] }] }] });
  assert.deepEqual(validateLesson(withGuide(["which gene", "what it does"]), SVG), []);
  for (const bad of ["which gene", [], ["which gene", ""], [3]]) {
    const errs = validateLesson(withGuide(bad), SVG);
    assert.ok(errs.some((e) => /discuss d/.test(e) && /guide/.test(e)), `${JSON.stringify(bad)}: ${errs.join("; ")}`);
  }
});
