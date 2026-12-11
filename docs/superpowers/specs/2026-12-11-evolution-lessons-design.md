# Evolution final: diagram lessons with formula diagrams — design

Date: 2026-12-11 · Status: approach A chosen; awaiting the student's review

Builds on `2026-12-07-anima-lessons-design.md` (the lesson engine). Everything there holds unless this document changes it.

## 1. Intent

**Who:** the same student, now studying for an evolution final exam. Same ADHD-friendly shape: short steps, typed recall, no guilt mechanics.

**What the student asked for:**
- "The same system" as the BIOL 3050 Diagram Lessons, for the evolution final.
- Scope: lectures 10–20. The student knows lectures 1–9 well. Lecture 21 is the exam review and repeats slides from 14–20; it is used to weight what matters, not as a topic.
- Approach **A** (chosen): keep the engine, adapt the content to a multiple-choice exam; no multiple-choice mode.
- **The biggest help: "diagramizing" the formulas**, explaining step by step how each formula is built and how it works.

**The exam (from the review lecture):** Sunday 2026-12-13, 3:30–6:30 pm. Cumulative, multiple choice, about 100 questions (25-25-50). An equation sheet is provided (quantitative genetics added), except basic Hardy-Weinberg, which must be known. Some questions need a small calculation without a given equation (fixation probability, relative fitness, means). Ratios must be read correctly (for example dN/dS). The instructor's advice: answer every learning objective; know terms and key points; for examples, know the point, not the details.

**Why now:** the design is finished Friday evening, 2026-12-11 (Halifax time). Three study days remain: Friday night, Saturday, Sunday morning.

**Success looks like:**
- For each formula, the student can say what every symbol is, where the formula comes from, what happens at its extremes, and can work a slide-style number problem.
- Every learning objective of L10–L20 is a discuss item the student has answered.
- Claude can read the stats later and name the weak formulas and topics.

## 2. What changes from BIOL 3050

| BIOL 3050 | Evolution final | Why |
|---|---|---|
| Discuss = written exam questions from drill sheets | Discuss = the lecture's **learning objectives**, answer scripts from the slides | The instructor says the LOs are the target; the exam is MC, so no essay prompts exist |
| Recall = what a part is and does | Same, plus **"which one?" contrasts** and **calculation drills** | MC questions discriminate close concepts and ask small calculations |
| Diagrams = structures and processes | Same, plus **formula diagrams** (section 3) | The student's main request |
| Source: drill sheets | Source: lecture slides L10–L20 (extracted with `pdftotext -layout`, figures viewed as page images) | No drill sheets for this course |
| Test date 2026-12-08 | Test date **2026-12-13** | |

Tags: `not-on-slides` for anything the slides don't say (kept rare), `worked-out` for practice numbers that are not on the slides (the answer was computed, not copied), `textbook` (λ) if a textbook fact is needed.

## 3. Formula diagrams

A formula diagram puts the equation at the top as a row of **separate symbol parts** (each symbol is its own `data-part`), with a picture below whose pieces are the same quantities drawn (bars, a histogram, an island, a pedigree, a 2×2 grid). Each symbol and its picture share a colour **and** a label, never colour alone.

**Step pattern for one formula** (about 8–14 steps):
1. **The question it answers** ("How much does a population change in one generation of selection?").
2. **Each ingredient, one per step:** the symbol appears and its picture piece appears or highlights, with what it means in one sentence.
3. **Assembly:** the operators appear and the pieces join; a step says why they combine that way (multiply because both must happen, subtract because it is a gap, divide to make it a ratio).
4. **A worked example with the slide's own numbers,** plugged in one value per step.
5. **Predicts at the extremes:** "h² = 0. What is R?", "m = 0?", "p_t = p_m?", "r = 0.5, b = 3, c = 1: does the allele spread?". The reveal changes the picture (a bar shrinks, a slope flattens, the arrow stops).
6. **Reading the result:** sign, size, what > 1 or < 1 means, the key point.

**Recall for formulas:** a symbol is cued on the diagram with "?" ("What is this term?"); "Which formula would you use when …?"; calculation prompts with numbers (answer is the number, with accepted roundings as forms); "What happens to X when Y doubles / is 0?". The equation sheet exists, so recall stresses meaning, use and reading results over memorizing symbols, except Hardy-Weinberg, which is drilled as written.

**Formulas covered** (from the slides): selection by relative fitness (ω, mean fitness w̄, frequency after selection) and HW allele frequencies (L10); migration, p_{t+1} = m·p_m + (1 − m)·p_t and Δp = m(p_m − p_t) (L10); fixation probability and heterozygosity loss, H_{g+1} = H_g(1 − 1/2N) (L10–11); dN/dS and pN/pS ratios (L11); expected haplotype frequencies and D = g_AB·g_ab − g_Ab·g_aB (L12); the twofold cost of sex (L12); phenotype classes from additive loci, VP = VG + VE, VG = VA + VD + VI, H² = VG/VP, h² = VA/VP, the parent–offspring slope (L14); S = z* − z̄, relative fitness w̃ = W/w̄, β = S/VP, R = h²S (L15); r along pedigree paths, inclusive fitness, Hamilton's rule rb > c (L18).

## 4. Topics

About two per lecture, in lecture order on the home screen. Formula topics are **built and published first**, quantitative genetics first (L14, L15: their equations are new to the sheet for this exam, never on a midterm), then L18, then L10–L12; then the concept topics in lecture order. Final grouping is the builder's call once each lecture is read; this is the starting list.

| L | Topic | Formula? |
|---|---|---|
| 10 | Selection, worked step by step (ω, w̄, after-selection frequencies) | yes |
| 10 | Migration: the island model | yes |
| 10 | Nonrandom mating and inbreeding; variation within vs between populations | |
| 10–11 | Drift: sampling error, fixation, heterozygosity loss, Ne vs N | yes |
| 11 | Bottlenecks and founder effects | |
| 11 | Neutral theory as a null model: dN/dS and pN/pS | yes |
| 12 | Linkage disequilibrium and D | yes |
| 12 | Why sex? Twofold cost, purging mutations, Fisher–Muller, Red Queen | yes (twofold cost) |
| 13 | Anisogamy and the cost of eggs vs sperm | |
| 13 | Female choice: direct benefits, good genes and the handicap, Fisher runaway, sensory bias | |
| 13 | Male–male competition and sexual conflict | |
| 14 | Polygenic traits, variance, and H² vs h² | yes |
| 14 | Parent–offspring regression; genes vs environment; misreading heritability | yes |
| 15 | Selection differential, relative fitness and the selection gradient | yes |
| 15 | The breeder's equation; modes of selection; keeping variation | yes |
| 16 | Species concepts | |
| 16 | Allopatric, parapatric and sympatric speciation | |
| 16 | Reproductive isolation: pre/postzygotic, ploidy, Dobzhansky–Muller, Haldane's rule | |
| 17 | Extinction and the fossil record; Permian vs K–Pg | |
| 17 | Tempo and pattern: gradualism vs punctuated equilibrium, anagenesis vs cladogenesis | |
| 18 | Relatedness, inclusive fitness and Hamilton's rule | yes |
| 18 | Paths to cooperation, group selection, family conflict | |
| 18 | Honest communication | |
| 19 | Mutualism, cheaters and cospeciation | |
| 19 | Arms races, mosaic coevolution, cultural evolution | |
| 20 | Apes and deep coalescence | |
| 20 | Hominins, out of Africa, Neanderthals and Denisovans | |

## 5. Goals, non-goals, anti-goals

**Goals:** formula diagrams for every formula above; every L10–L20 learning objective as a discuss item; contrasts and calculations in recall; first lessons published tonight, the rest republished as they land.

**Non-goals:** a multiple-choice mode; lectures 1–9; lab material (not examined); interactive sliders inside lessons (the engine has none; a later option).

**Anti-goals:** formula steps that show the whole equation at once with a paragraph under it; numbers that don't match the slides; example details taught as if they will be tested (teach the point the example makes); anything committed that contains course content.

## 6. Engine changes

Kept minimal so lessons ship tonight.
- **Matcher:** normalise with NFKD instead of NFD so superscripts and subscripts match plain digits and letters (`h²` = `h2`, `p₁` = `p1`). With tests.
- Nothing else is required. Formula parts use the existing verbs (`show`, `focus`, `pulse`, `state`, `flow`).

## 7. Delivery and layout

- Course folder `study/local/evolution/` (git-ignored): `course.mjs` (`id: "evo-final"`, `testDate: "2026-12-13"`), `lessons/NN-slug/{lesson.mjs, diagram.svg}`, `out/`.
- A new private artifact, **Evolution Diagram Lessons**, published from `out/` with the same capabilities as BIOL 3050 (`db` owner-only, `user`, `dictation`). BIOL 3050 is untouched.
- Increment 1 (tonight): the matcher change and the first formula topics (H² vs h², the breeder's equation and its parts), published. Then republish as each topic lands.
- Checks per publish: unit tests, the lesson validator, one Playwright pass over new lessons at 390 px (steps advance, no console errors, text not under 12 px, no overlapping labels in the formula row).

## 8. Left to the builder

Exact topic split after reading each lecture; which picture goes under each formula; practice numbers (tagged `worked out`); copy wording.
