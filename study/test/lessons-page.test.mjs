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
