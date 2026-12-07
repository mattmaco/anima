# Anima lessons: diagrams that teach, then typed recall — design

Date: 2026-12-07 · Status: approach A chosen in brainstorming; awaiting builder check and the student's review

## 1. Intent

**Who:** a student studying for BIOL 3050 (plant development) Test 3, who wants studying shaped around a short attention span (ADHD-friendly design).

**What the student asked for:**
- A program that combines Anima diagrams with active recall. The diagrams do the teaching: each comes with an explanation and an animation.
- Research on teaching with diagrams and on UI/UX for an ADHD attention span, and a build that follows it.
- First course: BIOL 3050 Test 3, from the student's drill sheets (11 topics covering exam questions Q6–Q41; each sheet has an answer script, a diagram to draw, mutant what-ifs and drill lines).
- **Recall is typed**: answers are typed from memory (chosen over drag-to-rebuild and paper-then-check).
- **Marking**: a key-term check, then a self-mark of Again / Hard / Good / Easy, like Anki. The self-mark is the verdict.
- **Claude can read the stats**: every answer is stored where Claude can read it in a later chat, to track answers and find weak spots.
- **Approach A**: a lesson engine inside Anima, with the course lessons kept private (chosen over a hand-built page and over a mode in an existing Course Quiz Bank artifact).
- Look to the existing Body Plan Diagrams and Phytohormone Diagrams pages for design and for how they use the kit's animation ideas.

**Why now:** Test 3 is on Tuesday, 2026-12-08. This design was finished on Sunday evening, 2026-12-06, in the student's time zone, so there are three study days: Sunday night, Monday and Tuesday morning. The test asks for answers that "diagram" and "discuss". The build ships in increments, and course lessons come before everything public.

**Success looks like:**
- The student opens one topic and, in 5–8 minutes, goes from watching the diagram build to typing its key lines from memory.
- Misses come back until learned.
- In a later chat, Claude reads the attempts and can say which prompts and topics are weak.
- A new topic costs a drawing and a data file, with no engine change, and the engine works for the next course.

## 2. Research basis

| Finding | Design consequence |
|---|---|
| Animation beats static pictures modestly overall (Höffler & Leutner 2007, d = 0.37; Berney & Betrancourt 2016, g = 0.23), and clearly when the change itself must be learned (later re-analysis of the same data). | Animate processes (a protein moving one layer, a gene domain spreading in a mutant, a lineage stepping forward). Keep structures still. |
| Segmenting (learner-paced chunks) has small-to-medium effects on retention and transfer (Rey et al. 2019, 56 studies). Imposed pauses help low-working-memory learners most. Signalling (cueing the relevant part) helps. | One step = one sentence + one visible change, advanced by a tap. No autoplay through steps. Dim what the step is not about. |
| Self-explanation prompts: g = 0.55 (Bisra et al. 2018). With animations, self-explanation helped only when cues highlighted the essential parts (de Koning et al. 2011). Predict-then-observe prompts are used with animations. | At mutant what-ifs the diagram pauses and asks for a typed prediction before showing the answer. |
| Practice tests beat restudy (Adesope et al. 2017). Successive relearning (retrieve to criterion each session, return on later days) is strongest (Rawson & Dunlosky). College students with ADHD benefit from retrieval as much as peers (Knouse et al. 2020; Minear et al. 2023), but retrieval does not make up for weak encoding. | Teach first (Watch), test immediately (Recall), retrieve to criterion in-session, bring misses back on later days. |
| Testing memory of abstract shapes shows weak or negative effects; meaningful items in a picture (map landmarks) show testing benefits. | Recall asks what a part is and what it does, in words, cued by the diagram; it never grades drawing. |
| ADHD: delay aversion, so feedback should be immediate. Gamification gains are mostly short-term; streak pressure can backfire. Little direct evidence on UI for ADHD; much of this row is inference. | Instant key-term feedback, visible progress in small pieces, no streaks, points or overdue guilt. |

Sources: Höffler & Leutner (leibniz-ipn.de), Berney & Betrancourt (tecfa.unige.ch), Rey et al. (doi 10.1007/s10648-018-9456-4), Bisra et al. 2018, Adesope et al. 2017 (Review of Educational Research 87(3)), Dunlosky & Rawson on successive relearning, Minear et al. 2023 (PMC10397724), visual testing effect review (PMC10519161), Frontiers in Education 2025 (10.3389/feduc.2025.1668260).

## 3. Goals, non-goals, anti-goals

**Goals**
- A generic, committed lesson engine: stepped animated diagram, inline predictions, typed recall with a key-term check, Anki-style self-marks, a short-horizon review schedule, stats storage Claude can read.
- Private BIOL 3050 lessons built from the drill sheets, delivered as one private claude.ai artifact usable on phone and laptop.

**Non-goals**
- Multiple choice, drag-to-rebuild, or grading drawings.
- Claude grading answers (the student chose key terms plus a self-mark).
- Merging with the Course Quiz Bank. Its "learned = right on 3 different days" rule is mirrored, not shared.
- Gallery-standard web sourcing for private lessons; they cite the drill sheets.
- Storyteller integration.

**Anti-goals (failure even if it works)**
- Steps that autoplay past the student, or walls of text.
- A key-term check that overrides the self-mark.
- Streaks, scores, red overdue counters, or anything that guilt-trips.
- Course content committed to this public repo.
- Facts not on the drill sheets, or dropping the sheets' "worked out" and "not on slides" tags.

## 4. Constraints

- `mattmaco/anima` is public. Course content lives only in git-ignored `study/local/`; `git status --porcelain study/local` must print nothing.
- Anima has zero runtime dependencies. The build uses Node built-ins; the page is plain JS, CSS and SVG.
- Delivery: a private claude.ai artifact (multi-file, published from the build output). Page capabilities used: `db` (stats), `user` (identity), `dictation` (speak an answer). Each may resolve `null`; the page works without them (localStorage fallback, dictation button hidden).
- Anima's accessibility bar: both themes, `prefers-reduced-motion` (instant changes, steps still advance by tap), full keyboard use, AA contrast, meaning never by colour alone. SVG text at least 12 px when the page is 390 px wide; tap targets at least 44 px.
- Content fidelity: only what the drill sheets say, cited back to sheet and chunk.
- Source: the drill sheets are a 23-page PDF the student uploaded to this session (one sheet per topic: answer scripts, diagram to draw, mutants and what-ifs, drill lines). The build step extracts it with `pdftotext -layout` into `study/local/biol3050/sheets.txt`, per `references/study.md`; lessons are written from that text. The sheets use exactly two tags, "worked out" and "not on slides".

## 5. Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | Lesson engine in Anima (`study/lessons/`), private course lessons in `study/local/`, bundled into one private artifact | More work before the first topic plays; each later topic is mostly data and the engine carries to other courses | **Chosen**: matches "use the Anima kit" and makes recall, marking and stats reusable |
| B | One hand-built artifact like Body Plan Diagrams | Fastest first topic; every topic hand-wired; nothing reusable | Rejected |
| C | A new mode in the Course Quiz Bank artifact | Stats and schedule exist, but it is a multiple-choice app; typed lessons would be bolted on and could break other courses' review | Rejected |

Drawing method (my call): diagrams are hand-drawn SVG with named parts, animated by the lesson's steps. The topics are very different shapes (whorl bars, cell lineages, root rings, feedback loops); a generated box layout would look templated.

## 6. Design

### 6.1 What the student sees

**Home.** One next-step card at the top (for example "Next: ABCE model · lesson · about 6 min", or "12 reviews ready · about 5 min"), then the topic list, each with a plain status (new, learning n of m, learned). An optional test date shows as a neutral countdown. Nothing red for overdue work.

**A lesson** has four phases. The student can stop at any point; it saves and resumes exactly there.

1. **Watch.** The diagram sits on top, the step caption below: one sentence of at most about 25 words, key terms in bold, the sheet's tags shown where present. Back and Next are large buttons; step dots show "4 of 9". Each step makes one visible change (parts fade in, a part moves, a domain recolours, dots flow along an arrow) and dims what the step is not about. Keyboard: Space or → next, ← back.
2. **Predict** (inside Watch, at the sheet's mutant what-ifs). The diagram pauses on a question ("C is lost. What is in each whorl?"). The student types a guess or taps Skip; key terms light up; then the answer plays as a change of state on the diagram with one line of explanation. Predictions are logged but not scheduled.
3. **Recall.** Prompts one at a time. The cue is either a drill line's left column ("Lose B") or the diagram with one part highlighted and labelled "?" ("Which genes are in this bar?"). The student types (or dictates) and submits, then sees the typed answer with matched terms marked ✓, the model answer with missed terms marked ✗, and four buttons: Again, Hard, Good, Easy (keys 1–4). Again sends the prompt back after three other prompts in this sitting (or to the end if fewer remain). Hard, Good and Easy count as recalled. The sitting is done when every prompt has been recalled once (retrieval to criterion); a prompt marked Again keeps coming back until it is (my call, as in Anki).
4. **Discuss.** The exam question itself, with a larger text box. After submit, the answer script appears as a checklist of points; each point is lit when its key terms are found in the answer. The student marks the whole answer Again to Easy. Discuss items are scheduled like prompts (my call: the test asks for these answers, so they must be spaced too).

A short done screen says what was learned and when the rest comes back, with one next-step button.

**Review.** Due prompts and discuss items across all topics, interleaved, in batches of 10 with at most two discuss items per batch (my call, so a batch stays about 5 minutes), each cued with its diagram where it has one. After a batch: "One more batch" or "Done".

### 6.2 Key-term check

- Each prompt has terms; each term is a list of accepted forms (for example `["AP3", "APETALA3"]`).
- Normalise: lowercase, strip accents, treat punctuation and hyphens as spaces, collapse whitespace; digits and Greek letters are kept.
- A form matches as a whole-word phrase. Forms of five or more characters tolerate one typo (Damerau-Levenshtein distance 1); shorter forms (gene symbols such as AP3, PI, AG) must match exactly.
- `ordered: true` prompts (for example a whorl sequence such as sepal, sepal, carpel, carpel) require the terms in order, repeats included.
- Hits and misses are shown with ✓ and ✗ and text, never colour alone. The check never selects a mark. The four buttons always need the student's tap.

### 6.3 Review schedule (short horizon, test-aware)

Per prompt or discuss item: `due` (date), `lastMark`, `goodDays` (distinct dates whose first attempt was marked Good or Easy), `seen`.

**The first attempt of the day decides** (my call): it sets `due` and whether the day counts toward `goodDays`. Later attempts that day only drive requeueing within the sitting. An item missed and then got right the same day comes back tomorrow, because the first attempt is the one that shows what was remembered.

| Mark | Effect |
|---|---|
| Again | Back in this sitting after three other prompts; due tomorrow |
| Hard | Due tomorrow |
| Good | Due in 2 days |
| Easy | Due in 4 days |

If a test date is set, no due date falls after the test day itself, so everything not yet learned is due again on the test morning (my call: with a test tomorrow, the morning review is the only spacing there is). The test date is set to 2026-12-08 for this course. All dates (due, `goodDays`, "today") use the device's local calendar date, never UTC (my call: the student's evening is already the next day in UTC). Three study days make the three-day "learned" rule reachable before the test. **Learned** = Good or Easy on three different days (the Quiz Bank rule).

### 6.4 Stats Claude can read

Stored with the artifact's `db`, owner-only. Not under `data/users/<id>/`, which is private even from the owner, so Claude acting for the owner could not read it.

| Path | Fields |
|---|---|
| `attempts/{auto id}` | `at` (ISO time), `course`, `topic`, `prompt`, `kind` (`recall`, `discuss`, `predict`), `typed`, `hits`, `missed`, `mark`, `ms` (time to submit), `sitting` |
| `state/{promptId}` | `due`, `lastMark`, `goodDays`, `seen` |
| `meta/settings` | `testDate`, `theme` |

Rules: `attempts`, `state` and `meta` are read and written by the owner only. If `db` resolves `null`, the same records go to localStorage and an "Export my answers" button downloads them as JSON (to paste or attach in a chat). When `db` becomes available, unsent local attempts are uploaded once.

`study/lessons/README.md` gets a short section for Claude: how to read a student's stats with the artifact db tools (query `attempts` by topic and mark; list `state` where `goodDays` is under 3).

### 6.5 Lesson format

One folder per topic: `lesson.mjs` plus `diagram.svg`.

```js
export default {
  id: "abce", order: 1, title: "The ABC and ABCE models",
  questions: ["Q21", "Q22"], source: "Drill sheet: ABC/ABCE · chunks 26–27",
  diagram: "diagram.svg",              // parts carry data-part="…"
  states: {                            // named arrangements of parts (wild type, mutants)
    wt: { barA: { x: 0, w: 2 }, barC: { x: 2, w: 2 } },
    ag: { barA: { x: 0, w: 4 }, barC: { hidden: true } },
  },
  steps: [
    { say: "Organ identity is set by **five homeotic genes**, all **MADS box** transcription factors.", show: ["whorls"] },
    { say: "The **A class**, AP1 and AP2, acts in **whorls 1 and 2**.", show: ["barA"], focus: ["barA"] },
    { predict: "C is lost. What is in each whorl?", terms: [["sepal"], ["petal"], ["petal"], ["sepal"]], ordered: true,
      then: { state: "ag", say: "A spreads into every whorl: **sepal, petal, petal, sepal**." }, tag: "worked-out" },
  ],
  prompts: [
    { id: "a-class", cue: "A-class genes", answer: "AP1 and AP2, active in whorls 1 and 2.", terms: [["AP1", "APETALA1"], ["AP2", "APETALA2"], ["whorls 1 and 2", "whorl 1 and 2"]] },
    { id: "bar-b", cue: { part: "barB", ask: "Which genes are in this bar?" }, answer: "AP3 and PI", terms: [["AP3", "APETALA3"], ["PI", "PISTILLATA"]] },
  ],
  discuss: [
    { id: "q22", ask: "What is the significance of the E function genes in the ABCE model?",
      points: [{ text: "ABC genes are required but not sufficient …", terms: [["required"], ["not sufficient"]] }] },
  ],
};
```

**Step verbs:** `show` / `hide` (fade parts in or out), `focus` (dim all other parts), `state` (tween to a named state: translate, scale, opacity and fill only), `flow` (dots along a path part, the Body Plan runtime's idea), `pulse` (brief emphasis). `say` supports `**bold**` and `*italic*` only. `tag` is `worked-out` or `not-on-slides`, rendered as the sheets render them.

**Build validation** (fails with messages and writes nothing, like `study/build.mjs`): every referenced part exists in the SVG; ids are unique across the course; every prompt has at least one term; every term has a form that appears in its own answer text (so the model answer can mark it); every SVG text is at least 12 px at a 390 px page width.

### 6.6 Look and feel

- Body Plan / Phytohormone "lab plate" language: sage ground, surface plates with mono corner labels (`Fig n` and the sheet cite), Literata display, IBM Plex Sans and Mono, the slides' region colours, amber accent, trap red. Both themes.
- Unlike those pages, diagrams read at 390 px wide without sideways scrolling: drawn portrait-friendly, about 4:3 or taller.
- One column on phones: diagram first, caption and controls below; the text box does not grab focus on phones (the keyboard would cover the diagram).
- The frontend-design skill guides the visual details during the build.

### 6.7 Repository layout

```
study/lessons/                      committed
  build.mjs                         course folder → artifact folder (index.html, app.js, style.css, lessons/)
  runtime/                          player, recall, match, schedule, store, app (plain JS modules)
  style.css
  README.md                         lesson format, step verbs, stats schema, reading stats as Claude
study/test/lessons-*.test.mjs       matcher, schedule, validator and page tests
examples/study-lesson-<topic>/      public demo lesson from general textbook knowledge (not course material)
references/study.md                 a "Lessons" section; SKILL.md routes "teach me with diagrams, then quiz me" here
study/local/biol3050/               git-ignored
  lessons/NN-slug/{lesson.mjs, diagram.svg}
  out/                              built artifact folder
```

Publishing: the `out/` folder goes to a new private artifact ("BIOL 3050 Diagram Lessons") via the artifact server's file publish, then its capabilities are declared (`db` with the owner-only rules above, `user`, `dictation`).

### 6.8 Rollout

The test is tomorrow, so course lessons come first and public work waits until after it.

- **Increment 1 (first publish, as fast as possible):** the engine (player, predict, recall, discuss, key-term check, marks, schedule, stats) and two topics with different shapes that both ask for a diagram of a model: ABC/ABCE (bars over whorls, mutant spreading) and CLAVATA–WUSCHEL (a feedback loop between two zones). Published as the private artifact. Confirm that Claude can read the stored stats with the db tools.
- **Increments 2+ (republished as each lands, no wait for feedback):** the other nine topics. Questions that say "diagram" or "draw" go first: stomatal development (Q34, Q27, Q28), the seedling's two axes (Q6, Q7); then SHR/SCR (Q20), MP/SHR/STM (Q8), the switch to flowering (Q41, Q11), auxin (Q23, Q29, Q30), root hairs and trichomes (Q26, Q35), self-incompatibility and fertilization (Q12), imprinting and endosperm (Q39, Q40), antagonistic pairs and asymmetric divisions (Q25, Q36). Body Plan drawings are reused where they exist (embryo regions, radial rings, SHR/SCR).
- **After the test:** the public demo lesson, `study/lessons/README.md`, the `references/study.md` lessons section and SKILL.md routing, and the full page-test suite.

### 6.9 Testing

- Unit: matcher (normalisation, accepted forms, typo tolerance, short symbols exact, ordered sequences with repeats), schedule (intervals, test-date cap, learned rule), lesson validator.
- Before the first publish: unit tests above, plus one Playwright smoke test (step a lesson, answer, mark, reload and resume, no console errors, 390 px text sizes). The rest of the page suite follows after the test.
- Page (Playwright, the existing helpers): step through a lesson forward and back; reduced motion; type an answer and see ✓/✗; mark Again and see it return after three prompts; reload and resume; localStorage fallback when `db` is absent; text sizes and no overlaps at 390 px; both themes; no console errors.
- Look once: one contact sheet of the round's lessons, both themes, phone and laptop widths.

## 7. Left to the builder

Tween implementation; per-diagram colours within the palette; UI copy wording; exact typo threshold beyond the rule above; whether Watch and Recall are offered as separate sittings; the demo lesson's topic; export file format details.

## 8. Still open

- Nothing blocking. The student may name weak topics to move them up the order.
