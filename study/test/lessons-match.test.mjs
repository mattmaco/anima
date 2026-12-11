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
  assert.deepEqual(r.hits, [0, 1]);
  assert.deepEqual(r.missed, []);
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
  assert.ok(matchTerms("sepal, petal, sepal", terms, { ordered: true }).missed.length > 0);
});

test("unordered repeats need repeated words", () => {
  const r = matchTerms("petal and sepal", [["sepal"], ["petal"], ["petal"]]);
  assert.deepEqual(r.hits, [0, 1]);
  assert.deepEqual(r.missed, [2]);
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

test("accents and Greek letters", () => {
  assert.deepEqual(matchTerms("Gαs coupling, café", [["gαs"], ["cafe"]]).hits, [0, 1]);
});

test("normalize folds superscripts and subscripts", () => {
  assert.equal(normalize("h² = VA/VP").norm, "h2 va vp");
  assert.deepEqual(matchTerms("h2 times S", [["h²"]]).hits, [0]);
  assert.deepEqual(matchTerms("h² times S", [["h2"]]).hits, [0]);
  assert.deepEqual(matchTerms("p₁ rises", [["p1"]]).hits, [0]);
  const r = matchTerms("h² x", [["h2"]]);
  assert.equal(highlight("h² x", r.spans).startsWith('<mark class="hit">h²</mark>'), true);
});
