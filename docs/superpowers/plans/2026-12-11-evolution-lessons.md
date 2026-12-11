# Evolution Final Lessons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Private evolution-final lessons (L10–L20) on the existing lesson engine, led by formula diagrams, published as a new private artifact in increments starting tonight.

**Architecture:** One engine change (NFKD in the matcher). Everything else is course data under git-ignored `study/local/evolution/`, built by `study/lessons/build.mjs` and published from `out/` with the artifact server's file publish.

**Tech Stack:** Node 22 built-ins, hand-drawn SVG, Playwright (preinstalled) for the per-publish check.

**Spec:** `docs/superpowers/specs/2026-12-11-evolution-lessons-design.md` (and the engine spec `2026-12-07-anima-lessons-design.md`)

## Global Constraints

- Course content only under `study/local/` (git-ignored). `git status --porcelain study/local` prints nothing before every commit.
- `course.mjs`: `id: "evo-final"`, `title: "Evolution · Final exam"`, `testDate: "2026-12-13"`.
- SVG viewBox 360 wide; every `font-size` ≥ 12; parts named with `data-part`.
- Captions: one sentence, about 25 words at most, `**bold**`/`*italic*` only.
- Content from the L10–L20 slides only. Tags: `worked-out` for practice numbers not on slides, `not-on-slides`, `textbook` (λ).
- Formula topics follow the spec's step pattern: question → one ingredient per step → assembly and why → slide worked example → predicts at extremes → reading the result.
- Each lecture's learning objectives become that lecture's discuss items.
- Meaning never by colour alone: every coloured symbol also carries its label.

## Review Focus

1. **Typed numbers** ("0.71", ".71", "205.6", "206") → a correct calculation lights its term. Each calc prompt lists the roundings as forms; the validator checks the answer contains one.
2. **Typed superscripts/subscripts** ("h²" vs "h2", "VA" vs "Vₐ") → match the same term. Task 1 test.
3. **Formula row at 390 px** → symbols do not overlap and stay ≥ 12 px. Playwright check in Task 3.
4. **Predict reveals that change a picture** (slope flattens, bar shrinks) → Back from the reveal restores the earlier picture. Covered by the player's cumulative render; checked in Task 3's Playwright pass.
5. **A second course in the same browser** → BIOL 3050 progress untouched (store is keyed by course id). Checked by course id `evo-final` in Task 2.

---

### Task 1: Matcher treats superscripts and subscripts as plain characters

**Files:** Modify `study/lessons/runtime/match.mjs` (normalize); Test `study/test/lessons-match.test.mjs`

- [ ] Step 1: Add test `normalize folds superscripts and subscripts`: `normalize("h² = VA/VP").norm === "h2 va vp"`; `matchTerms("h2 times S", [["h²"]]).hits` deep-equals `[0]`; `matchTerms("p₁", [["p1"]]).hits` deep-equals `[0]`; the index map still points into the original text (`highlight` of `"h² x"` wraps `h²`).
- [ ] Step 2: Run `node --test study/test/lessons-match.test.mjs` → the new test fails.
- [ ] Step 3: Use `normalize("NFKD")` per character; every char of the decomposition maps to the original index.
- [ ] Step 4: Run all lesson tests → pass.
- [ ] Step 5: Commit.

### Task 2: Course scaffold

**Files:** Create `study/local/evolution/course.mjs`.
- [ ] Course file per Global Constraints; `node study/lessons/build.mjs study/local/evolution` builds once a lesson exists.

### Task 3: Increment 1 — quantitative genetics formula topics, published

**Files:** `study/local/evolution/lessons/{14a-heritability,14b-po-regression,15a-selection-strength,15b-breeders-equation}/{lesson.mjs,diagram.svg}`
- [ ] Read L14/L15 text and the figure pages; write each lesson; build (validator passes).
- [ ] Playwright pass at 390 px over each new lesson: step through every step (including predict reveals), no console errors, no SVG text under 12 px, formula-row text boxes don't intersect.
- [ ] Publish `out/` as a new private artifact "Evolution Diagram Lessons"; declare `{ db: { rules: [{ path: "", read: "owner", write: "owner" }] }, user: {}, dictation: {} }`.

### Task 4: Increment 2 — remaining formula topics

L18 relatedness and Hamilton's rule; L10 selection worked, migration; L10–11 drift and heterozygosity; L11 dN/dS; L12 LD and D (+ twofold cost of sex with the sex topic). Same checks; republish after each pair.

### Task 5: Increment 3 — concept topics in lecture order

The rest of the spec's topic table (L10 nonrandom mating, L11 bottlenecks, L12 sex, L13 ×3, L16 ×3, L17 ×2, L18 ×2, L19 ×2, L20 ×2). Same checks; republish after each lecture.
