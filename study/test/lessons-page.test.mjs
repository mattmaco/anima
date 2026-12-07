import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { buildCourse } from "../lessons/build.mjs";
import { playwright } from "./page-helpers.mjs";

const FIXTURE = new URL("./fixtures/lessons-course", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

// ES modules do not load from file://, so the build is served over http.
function serve(dir) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = join(dir, normalize(path === "/" ? "/index.html" : path));
    if (!file.startsWith(dir) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

test("lesson smoke: watch, predict, recall, mark, resume", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-page-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(url);

    // Home: the lesson thumbnail is drawn by the player, at rest.
    assert.ok(await page.$(".thumb svg.lp"), "thumbnail goes through the player");

    // Watch: forward with the arrow key, back with the button.
    await page.click("[data-next]");
    const count = () => page.textContent("[data-step-count]");
    assert.match(await count(), /\b1 of 4\b/);
    await page.keyboard.press("ArrowRight");
    assert.match(await count(), /\b2 of 4\b/);
    await page.click("[data-prev-step]");
    assert.match(await count(), /\b1 of 4\b/);

    // Predict: a wrong guess still reveals the answer step.
    await page.click("[data-next-step]");
    await page.click("[data-next-step]");
    await page.click("[data-next-step]");
    await page.waitForSelector("[data-predict] textarea");
    await page.fill("[data-predict] textarea", "wrong");
    await page.click("[data-predict-submit]");
    assert.match(await page.textContent("[data-step-caption]"), /Without insulin, blood glucose stays high/);

    // Recall: an empty Enter shows the answer with every term missed.
    await page.click("[data-next-step]");
    await page.waitForSelector("[data-answer]");
    const cue = () => page.textContent(".cue");
    assert.match(await cue(), /What senses blood glucose/);
    await page.focus("[data-answer]");
    await page.keyboard.press("Enter");
    await page.waitForSelector("[data-result] [data-mark]");
    assert.ok((await page.$$("[data-result] .miss")).length > 0, "missed terms are marked");
    assert.equal((await page.$$("[data-result] .hit")).length, 0, "nothing is marked as a hit");

    // Again (key 1) puts the cue back after the other prompts.
    await page.keyboard.press("1");
    assert.match(await cue(), /What signal is this/);
    for (let i = 0; i < 2; i++) {
      await page.click("[data-submit]");
      await page.keyboard.press("3");
    }
    assert.match(await cue(), /What senses blood glucose/);

    // Reload: the lesson resumes in recall on the same cue.
    await page.reload();
    await page.click("[data-next]");
    await page.waitForSelector("[data-answer]");
    assert.match(await cue(), /What senses blood glucose/);

    // Typed text is shown as text, never as markup.
    await page.fill("[data-answer]", "<b>x</b>");
    await page.click("[data-submit]");
    await page.waitForSelector("[data-result] [data-mark]");
    assert.match(await page.textContent("[data-result] .yours"), /<b>x<\/b>/);
    assert.equal(await page.$("[data-result] .yours b"), null);

    // Diagram text is at least 12 px tall at a 390 px page.
    const heights = await page.$$eval("[data-figure] svg text", (els) =>
      els.map((t) => t.getBoundingClientRect().height).filter((h) => h > 0));
    assert.ok(heights.length > 0, "diagram text is measured");
    for (const h of heights) assert.ok(h >= 12, `svg text is ${h.toFixed(1)} px tall`);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("notes: ask Claude from home and from a step; listed, cleared and kept on home", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-notes-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(url);
    const listed = () => page.$$eval("[data-notes] li", (els) => els.map((e) => e.textContent));

    // From home: Enter saves the note and closes the box.
    await page.click("[data-note]");
    await page.waitForSelector("dialog[open] [data-note-text]");
    await page.fill("[data-note-text]", "What is a GRAS protein?");
    await page.press("[data-note-text]", "Enter");
    await page.waitForSelector("dialog.note", { state: "detached" });
    assert.equal((await listed()).length, 1);
    assert.match((await listed())[0], /GRAS protein/);

    // From a lesson step: the note says where it came from, and typing in it does not move the lesson.
    await page.click("[data-next]");
    await page.keyboard.press("ArrowRight");
    const count = () => page.textContent("[data-step-count]");
    assert.match(await count(), /\b2 of 4\b/);
    await page.click("[data-note]");
    await page.waitForSelector("dialog[open] [data-note-text]");
    assert.match(await page.textContent("[data-note-about]"), /step 2/);
    await page.focus("[data-note-text]");
    await page.keyboard.type("why 1 then 3");
    await page.keyboard.press("ArrowRight");
    assert.match(await count(), /\b2 of 4\b/);
    await page.click("[data-note-save]");
    await page.waitForSelector("dialog.note", { state: "detached" });
    assert.match(await count(), /\b2 of 4\b/);

    // Back home: both are listed, the newest last, with where it came from.
    await page.click("[data-home]");
    const both = await listed();
    assert.equal(both.length, 2);
    assert.match(both[1], /why 1 then 3/);
    assert.match(both[1], /step 2/);

    // Clearing one keeps the other, across a reload.
    await page.click("[data-notes] li:first-child [data-note-clear]");
    assert.equal((await listed()).length, 1);
    await page.reload();
    assert.deepEqual((await listed()).map((t) => /why 1 then 3/.test(t)), [true]);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("the lesson bar stays on one line on a phone, even with the longest count", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-bar-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(url);
    await page.evaluate(() => localStorage.setItem("anima-lessons:demo-course:pos",
      JSON.stringify({ demo: { phase: "discuss", step: 0, queue: ["q1"], updatedAt: "2026-12-07T00:00:00.000Z" } })));
    await page.reload();
    await page.click("[data-next]");
    await page.waitForSelector("[data-answer]");
    assert.match(await page.textContent("[data-step-count]"), /Exam question/);
    // The exam question says what to cover, and how many points the script has, without the answer.
    assert.deepEqual(await page.$$eval("[data-guide] li", (els) => els.map((e) => e.textContent.trim())),
      ["what senses the change", "the signal and what it does", "what kind of loop this is"]);
    assert.match(await page.textContent("[data-guide]"), /2 points/);
    const r = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      return { doc: document.documentElement.scrollWidth, note: box("[data-note]").height, home: box("[data-home]").height };
    });
    assert.ok(r.doc <= 360, `page is ${r.doc} px wide`);
    assert.ok(r.note <= 48 && r.note === r.home, `Ask Claude is ${r.note} px tall, Topics ${r.home} px`);
  } finally {
    await browser.close();
    server.close();
  }
});

test("home shows how complete each topic is, and the course overall", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-progress-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(url);
    const bar = async (sel) => page.$eval(sel, (el) => ({
      now: Number(el.getAttribute("aria-valuenow")), role: el.getAttribute("role"), text: el.closest("li, section")?.textContent ?? "",
      fill: el.querySelector("span")?.style.width,
    }));
    const set = (key, value) => page.evaluate(([k, v]) => localStorage.setItem(`anima-lessons:demo-course:${k}`, JSON.stringify(v)), [key, value]);
    const seen = (ids) => Object.fromEntries(ids.map((id) => [`demo.${id}`, { due: "2099-01-01", lastMark: "good", lastDay: "2026-12-07", goodDays: ["2026-12-07"], seen: 1 }]));

    // New: nothing done. The demo has 4 steps and 4 questions, so each one is 12.5%.
    let topic = await bar('[data-progress="demo"]');
    assert.equal(topic.role, "progressbar");
    assert.equal(topic.now, 0);
    assert.match(topic.text, /0%/);
    assert.equal((await bar("[data-progress-all]")).now, 0);

    // Two steps watched: 2 of 8.
    await set("pos", { demo: { phase: "watch", step: 2, updatedAt: "2026-12-07T00:00:00.000Z" } });
    await page.reload();
    topic = await bar('[data-progress="demo"]');
    assert.equal(topic.now, 25);
    assert.match(topic.text, /25%/);
    assert.equal(topic.fill, "25%");

    // Every step watched and two questions answered: 6 of 8.
    await set("pos", { demo: { phase: "recall", step: 0, queue: ["effect", "q1"], updatedAt: "2026-12-07T00:00:00.000Z" } });
    await set("states", seen(["sensor", "signal"]));
    await page.reload();
    assert.equal((await bar('[data-progress="demo"]')).now, 75);
    assert.equal((await bar("[data-progress-all]")).now, 75);

    // Everything answered: done, even if the lesson is opened again from the start.
    await set("pos", { demo: { phase: "watch", step: 0, updatedAt: "2026-12-07T00:00:00.000Z" } });
    await set("states", seen(["sensor", "signal", "effect", "q1"]));
    await page.reload();
    topic = await bar('[data-progress="demo"]');
    assert.equal(topic.now, 100);
    assert.match(topic.text, /100%/);
    assert.equal((await bar("[data-progress-all]")).now, 100);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("saving settings closes the dialog even when the db never answers", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-hang-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    // A db that arrives but never answers a read or a write.
    await page.addInitScript(() => {
      const never = () => new Promise(() => {});
      const ref = () => ({ get: never, set: never });
      const db = { doc: ref, collection: () => ({ doc: ref, add: never, get: never }) };
      window.claude = { use: (name) => Promise.resolve(name === "db" ? db : null) };
    });
    await page.goto(url);
    await page.click("[data-settings]");
    await page.fill('dialog input[name="testDate"]', "2099-01-05");
    await page.click('dialog button[value="save"]');
    await page.waitForFunction(() => !document.querySelector("dialog"), null, { timeout: 2000 });
    assert.match(await page.textContent(".countdown"), /Test on/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("settings can start a topic over: confirm first, then 0% and step 1, answers kept", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-reset-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(url);
    const key = (k) => `anima-lessons:demo-course:${k}`;
    await page.evaluate((k) => {
      localStorage.setItem(k.pos, JSON.stringify({ demo: { phase: "recall", step: 0, queue: ["effect", "q1"], updatedAt: "2026-12-07T00:00:00.000Z" } }));
      const st = { due: "2099-01-01", lastMark: "good", lastDay: "2026-12-07", goodDays: ["2026-12-07"], seen: 1, updatedAt: "2026-12-07T00:00:00.000Z" };
      localStorage.setItem(k.states, JSON.stringify({ "demo.sensor": st, "demo.signal": st }));
      localStorage.setItem(k.attempts, JSON.stringify([{ id: "a1", prompt: "sensor", typed: "pancreas", mark: "good" }]));
    }, { pos: key("pos"), states: key("states"), attempts: key("attempts") });
    await page.reload();
    const pctNow = () => page.$eval('[data-progress="demo"]', (el) => Number(el.getAttribute("aria-valuenow")));
    assert.equal(await pctNow(), 75);

    // Cancel changes nothing.
    await page.click("[data-settings]");
    await page.selectOption("[data-reset-topic]", "demo");
    await page.click("[data-reset]");
    assert.match(await page.textContent("[data-reset-confirm]"), /Insulin feedback/);
    await page.click("[data-reset-no]");
    assert.equal(await page.isHidden("[data-reset-confirm]"), true);
    await page.click('dialog button[value="save"]');
    await page.waitForFunction(() => !document.querySelector("dialog"));
    assert.equal(await pctNow(), 75);

    // Confirm resets the topic.
    await page.click("[data-settings]");
    await page.selectOption("[data-reset-topic]", "demo");
    await page.click("[data-reset]");
    await page.click("[data-reset-yes]");
    await page.waitForFunction(() => !document.querySelector("dialog"));
    assert.equal(await pctNow(), 0);
    assert.match(await page.textContent("[data-next]"), /Start lesson/);
    const attempts = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).length, key("attempts"));
    assert.equal(attempts, 1, "past answers stay saved");

    // The lesson opens at step 1 after a reload.
    await page.reload();
    assert.equal(await pctNow(), 0);
    await page.click("[data-next]");
    assert.match(await page.textContent("[data-step-count]"), /\b1 of 4\b/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("textbook content is marked λ, with words for screen readers, on the topic and the step", { skip: !playwright }, async () => {
  const out = mkdtempSync(join(tmpdir(), "lessons-lambda-"));
  await buildCourse(FIXTURE, out);
  const server = await serve(out);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(url);
    const chip = (sel) => page.$eval(sel, (el) => ({
      shown: [...el.childNodes].filter((n) => !(n.classList?.contains("sr"))).map((n) => n.textContent).join("").trim(),
      spoken: el.querySelector(".sr")?.textContent ?? "", title: el.getAttribute("title") ?? "",
    }));
    const row = await chip('[data-lesson="demo"] .tag-textbook');
    assert.equal(row.shown, "λ");
    assert.match(row.spoken, /textbook, not the slides/);
    assert.match(row.title, /textbook/);
    await page.click("[data-next]");
    const step = await chip("[data-step-caption] .tag-textbook");
    assert.equal(step.shown, "λ");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
