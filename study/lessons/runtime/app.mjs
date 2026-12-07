// The lesson app: home, a lesson (watch → recall → discuss → done), review, settings.
import { esc, inline } from "./text.mjs";
import { highlight, matchTerms } from "./match.mjs";
import { addDays, applyMark, isDue, isLearned, localDate, pickReview, Sitting } from "./schedule.mjs";
import { createStore } from "./store.mjs";
import { createPlayer } from "./player.mjs";

const MARKS = [
  { mark: "again", label: "Again", key: "1" },
  { mark: "hard", label: "Hard", key: "2" },
  { mark: "good", label: "Good", key: "3" },
  { mark: "easy", label: "Easy", key: "4" },
];
const TAG_TEXT = { "worked-out": "worked out", "not-on-slides": "not on slides" };
// Textbook content shows the student's own mark, λ, with words for screen readers and a tooltip.
const TEXTBOOK = "from the textbook, not the slides";
const touch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

function tagHtml(tag) {
  if (tag === "textbook") return ` <span class="tag tag-textbook" title="λ: ${TEXTBOOK}"><span aria-hidden="true">λ</span><span class="sr">${TEXTBOOK}</span></span>`;
  return tag ? ` <span class="tag tag-${esc(tag)}">${esc(TAG_TEXT[tag] ?? tag)}</span>` : "";
}

function dayLabel(day, today) {
  if (!day) return "";
  if (day === today) return "today";
  if (day === addDays(today, 1)) return "tomorrow";
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export function boot({ course, lessons }) {
  const app = document.getElementById("app");
  const store = createStore({ courseId: course.id, storage: globalThis.localStorage });
  const items = [];
  const byKey = new Map();
  for (const lesson of lessons) {
    for (const p of lesson.prompts) {
      const it = { key: `${lesson.id}.${p.id}`, topic: lesson.id, kind: "recall", lesson, item: p };
      items.push(it); byKey.set(it.key, it);
    }
    for (const d of lesson.discuss) {
      const it = { key: `${lesson.id}.${d.id}`, topic: lesson.id, kind: "discuss", lesson, item: d };
      items.push(it); byKey.set(it.key, it);
    }
  }
  const testDate = () => store.getMeta().testDate ?? course.testDate ?? null;
  let screen = "home";
  let cleanup = () => {};
  let keyHandler = null;
  let dictation = null, dictTarget = null, dictPreview = null, dictButton = null;
  // What the student is looking at, saved with a note so Claude knows what the question is about.
  let here = { topic: "", where: "", about: "", seen: "" };
  const plain = (s) => String(s ?? "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

  // The theme follows the viewer: claude.ai sets data-theme on the root, and the CSS reads it.

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    keyHandler?.(e);
  });

  function setView(html, name) {
    cleanup(); cleanup = () => {};
    keyHandler = null;
    dictTarget = null; dictPreview = null; dictButton = null;
    screen = name;
    here = { topic: "", where: name, about: "", seen: "" };
    app.innerHTML = html;
    window.scrollTo?.(0, 0);
  }

  // ---------- capabilities (they may never arrive) ----------
  const use = globalThis.claude?.use?.bind(globalThis.claude);
  if (use) {
    use("db").then((db) => db && store.attachDb(db)).then(() => { if (screen === "home") home(); }).catch(() => {});
    use("dictation").then((d) => {
      if (!d) return;
      dictation = d;
      d.onPartial?.(({ text }) => { if (dictPreview) dictPreview.textContent = text; });
      d.onFinal?.(({ text }) => {
        if (!dictTarget || !text) return;
        dictTarget.value = `${dictTarget.value}${dictTarget.value && !/\s$/.test(dictTarget.value) ? " " : ""}${text}`;
        if (dictPreview) dictPreview.textContent = "";
      });
      d.onState?.(({ state }) => {
        if (!dictButton) return;
        const on = state === "listening";
        dictButton.setAttribute("aria-pressed", String(on));
        dictButton.textContent = on ? "Stop speaking" : "Speak answer";
      });
      document.querySelectorAll("[data-dictate]").forEach((b) => { b.hidden = false; });
    }).catch(() => {});
  }

  function wireDictation(root, textarea) {
    const btn = root.querySelector("[data-dictate]");
    if (!btn) return;
    btn.hidden = !dictation;
    dictTarget = textarea; dictButton = btn; dictPreview = root.querySelector("[data-dictate-preview]");
    btn.addEventListener("click", () => {
      if (!dictation) return;
      if (btn.getAttribute("aria-pressed") === "true") { dictation.stop?.().catch?.(() => {}); return; }
      dictTarget = textarea;
      const p = dictation.start();
      p?.catch?.((err) => {
        if (err?.code === "not_granted") { dictation = null; document.querySelectorAll("[data-dictate]").forEach((b) => { b.hidden = true; }); }
      });
    });
  }

  // ---------- status ----------
  function lessonStatus(lesson) {
    const keys = items.filter((i) => i.topic === lesson.id).map((i) => i.key);
    const states = keys.map((k) => store.getState(k));
    const learned = states.filter(isLearned).length;
    const seen = states.filter((s) => s.seen > 0).length;
    const pos = store.getPos(lesson.id);
    // Completeness: steps watched plus questions answered at least once. Questions come after the
    // steps, so any answer (or a later phase) means every step was watched.
    const steps = lesson.steps.length;
    const watched = seen > 0 || (pos && pos.phase !== "watch") ? steps : Math.min(pos?.step ?? 0, steps);
    const done = watched + seen, units = steps + keys.length;
    return { keys, learned, seen, total: keys.length, pos, inProgress: !!pos && pos.phase !== "done", started: !!pos || seen > 0,
      done, units, percent: pct(done, units) };
  }

  const pct = (done, units) => (units ? Math.round((done / units) * 100) : 0);
  // A labelled bar; its width is set after render (CSSOM, so a strict style policy cannot block it).
  const barHtml = (percent, label, attr) => `<span class="bar${percent === 100 ? " full" : ""}" role="progressbar" aria-valuemin="0" aria-valuemax="100"
    aria-valuenow="${percent}" aria-label="${esc(label)}: ${percent}% done" data-pct="${percent}" ${attr}><span></span></span>`;
  function fillBars(root) {
    root.querySelectorAll("[data-pct]").forEach((b) => { b.firstElementChild.style.width = `${b.dataset.pct}%`; });
  }

  function dueKeys() {
    const today = localDate();
    const all = store.allStates();
    return items.filter((i) => isDue(all[i.key], today)).map((i) => i.key);
  }

  function nextAction() {
    const open = lessons.find((l) => lessonStatus(l).inProgress);
    if (open) return { kind: "resume", lesson: open };
    const due = dueKeys().length;
    if (due) return { kind: "review", due };
    const fresh = lessons.find((l) => !lessonStatus(l).started);
    if (fresh) return { kind: "start", lesson: fresh };
    return { kind: "rest" };
  }

  // ---------- home ----------
  function home() {
    const today = localDate();
    const td = testDate();
    const next = nextAction();
    const due = dueKeys().length;
    let card = "";
    if (next.kind === "resume" || next.kind === "start") {
      const l = next.lesson, st = lessonStatus(l);
      const where = next.kind === "resume"
        ? (st.pos.phase === "watch" ? `Pick up at step ${st.pos.step + 1} of ${l.steps.length}` : st.pos.phase === "recall" ? "Pick up in recall" : "Pick up at the exam question")
        : `${l.steps.length} steps, then ${l.prompts.length + l.discuss.length} questions`;
      card = `<section class="next plate">
        <div class="thumb" aria-hidden="true"></div>
        <div class="next-text">
          <p class="next-label">${next.kind === "resume" ? "Carry on" : "Next lesson"}</p>
          <h2>${esc(l.title)}</h2>
          <p class="muted">${esc(l.questions.join(", "))}. ${esc(where)}.</p>
          <button class="btn primary" data-next data-go="${esc(l.id)}">${next.kind === "resume" ? "Resume lesson" : "Start lesson"}</button>
        </div></section>`;
    } else if (next.kind === "review") {
      card = `<section class="next plate solo"><div class="next-text">
        <p class="next-label">Up next</p><h2>${next.due} ${next.due === 1 ? "question is" : "questions are"} ready to review</h2>
        <p class="muted">About ${Math.max(1, Math.round(Math.min(next.due, 10) / 2))} minutes for a batch of up to 10.</p>
        <button class="btn primary" data-next data-review>Start review</button></div></section>`;
    } else {
      card = `<section class="next plate solo"><div class="next-text">
        <p class="next-label">Up next</p><h2>Nothing is due right now</h2>
        <p class="muted">Every lesson has been started. Open any topic to go through it again.</p></div></section>`;
    }
    let allDone = 0, allUnits = 0;
    const rows = lessons.map((l) => {
      const st = lessonStatus(l);
      allDone += st.done; allUnits += st.units;
      const status = st.inProgress ? "In progress" : !st.started ? "New" : `${st.learned} of ${st.total} learned`;
      return `<li><button class="topic" data-lesson="${esc(l.id)}">
        <span class="topic-title">${esc(l.title)}${tagHtml(l.tag)}</span>
        <span class="topic-meta">${esc(l.questions.join(", "))}</span>
        <span class="topic-status${st.learned === st.total && st.total ? " done" : ""}">${esc(status)}</span>
        <span class="topic-progress">${barHtml(st.percent, l.title, `data-progress="${esc(l.id)}"`)}<span class="pct">${st.percent}%</span></span>
      </button></li>`;
    }).join("");
    const overall = pct(allDone, allUnits);
    const countdown = td ? (() => {
      const days = Math.round((new Date(td) - new Date(today)) / 86400000);
      if (days < 0) return "";
      return `<p class="countdown">Test ${days === 0 ? "today" : days === 1 ? "tomorrow" : `on ${esc(dayLabel(td, today))}`}.</p>`;
    })() : "";
    setView(`<div class="home">
      <header class="masthead">
        <div><h1>${esc(course.title)}</h1><p class="muted">${esc(course.subtitle ?? "")}</p>${countdown}</div>
        <div class="mast-actions"><button class="btn ghost small" data-note>Ask Claude</button>
        <button class="btn ghost small" data-settings>Settings</button></div>
      </header>
      ${card}
      ${due && next.kind !== "review" ? `<button class="btn ghost wide" data-review>Review ${due} due ${due === 1 ? "question" : "questions"}</button>` : ""}
      <h2 class="section">Topics</h2>
      <section class="course-progress">
        <p class="course-progress-line"><span>All topics</span><span class="pct">${overall}%</span></p>
        ${barHtml(overall, "All topics", "data-progress-all")}
        <p class="muted course-progress-note">Counts steps watched and questions answered at least once.</p>
      </section>
      <ul class="topics">${rows}</ul>
      ${notesHtml()}
      ${store.pending() ? `<p class="muted small-print">${store.pending()} answers are saved on this device and will sync when your account connects.</p>` : ""}
    </div>`, "home");
    fillBars(app);
    app.querySelector("[data-go]")?.addEventListener("click", (e) => openLesson(lessons.find((l) => l.id === e.currentTarget.dataset.go)));
    app.querySelectorAll("[data-review]").forEach((b) => b.addEventListener("click", review));
    app.querySelector("[data-settings]").addEventListener("click", settings);
    wireNotes();
    const thumb = app.querySelector(".thumb");
    if (thumb && (next.kind === "resume" || next.kind === "start")) {
      const preview = createPlayer(thumb, next.lesson);
      preview.showAll();
      cleanup = () => preview.destroy();
    }
    app.querySelectorAll("[data-lesson]").forEach((b) => b.addEventListener("click", () => openLesson(lessons.find((l) => l.id === b.dataset.lesson))));
  }

  // ---------- lesson shell ----------
  function lessonShell(lesson, label) {
    setView(`<div class="lesson">
      <header class="lesson-bar">
        <button class="btn ghost small" data-home>Topics</button>
        <span class="fig-tag">Fig ${lesson.order}. ${esc(lesson.questions.join(", "))}</span>
        <span class="step-count" data-step-count>${esc(label)}</span>
        <button class="btn ghost small" data-note>Ask Claude</button>
      </header>
      <figure class="plate figure" data-plate><div class="figbox" data-figure></div>
        <figcaption class="source">${esc(lesson.source)}</figcaption></figure>
      <section class="panel" data-panel></section>
    </div>`, "lesson");
    app.querySelector("[data-home]").addEventListener("click", home);
    wireNotes();
    here = { topic: lesson.id, where: "lesson", about: lesson.title, seen: "" };
    const player = createPlayer(app.querySelector("[data-figure]"), lesson);
    cleanup = () => player.destroy();
    return { player, panel: app.querySelector("[data-panel]"), count: app.querySelector("[data-step-count]"), plate: app.querySelector("[data-plate]") };
  }

  function openLesson(lesson) {
    const pos = store.getPos(lesson.id);
    if (pos && pos.phase === "recall") return recallPhase(lesson, pos.queue);
    if (pos && pos.phase === "discuss") return discussPhase(lesson, pos.queue);
    return watchPhase(lesson, pos && pos.phase === "watch" ? pos.step : 0);
  }

  // ---------- watch ----------
  function watchPhase(lesson, start = 0) {
    const ui = lessonShell(lesson, "");
    const { player, panel } = ui;
    const sitting = `w${Date.now().toString(36)}`;

    function draw() {
      const i = player.index, s = lesson.steps[i];
      ui.count.textContent = `Step ${i + 1} of ${lesson.steps.length}`;
      here = { topic: lesson.id, where: `step ${i + 1}`, about: `${lesson.title}, step ${i + 1}`,
        seen: plain(player.isPredict(i) ? `${s.predict} ${s.then.say}` : s.say) };
      const last = i === lesson.steps.length - 1;
      const pred = player.isPredict(i) && !player.revealed;
      let body;
      if (pred) {
        body = `<div class="predict" data-predict>
          <p class="predict-q"><span class="predict-label">Predict first.</span> ${inline(s.predict)}</p>
          <label class="sr" for="pred">Your prediction</label>
          <textarea id="pred" rows="2" placeholder="Type what you expect, then check" data-answer></textarea>
          <div class="row"><button class="btn primary" data-predict-submit>Check my prediction</button>
          <button class="btn ghost" data-predict-skip>Show me</button></div></div>`;
      } else {
        const shown = player.isPredict(i) ? s.then : s;
        body = `<p class="caption" data-step-caption>${inline(shown.say)}${tagHtml(shown.tag ?? s.tag)}</p>
          <div data-guess></div>`;
      }
      panel.innerHTML = `${body}
        <nav class="stepnav" aria-label="Steps">
          <button class="btn ghost" data-prev-step ${i === 0 ? "disabled" : ""}>Back</button>
          <span class="dots" aria-hidden="true">${lesson.steps.map((_, k) => `<i class="${k < i ? "past" : k === i ? "now" : ""}"></i>`).join("")}</span>
          <button class="btn primary" data-next-step ${pred ? "hidden" : ""}>${last ? "Start questions" : "Next"}</button>
        </nav>`;
      panel.querySelector("[data-prev-step]").addEventListener("click", back);
      panel.querySelector("[data-next-step]").addEventListener("click", forward);
      if (pred) {
        const ta = panel.querySelector("textarea");
        const submit = () => checkPrediction(ta.value);
        panel.querySelector("[data-predict-submit]").addEventListener("click", submit);
        panel.querySelector("[data-predict-skip]").addEventListener("click", () => { player.reveal(); draw(); });
        ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } });
        if (!touch()) ta.focus();
      }
    }

    function checkPrediction(typed) {
      const s = lesson.steps[player.index];
      const r = matchTerms(typed, s.terms, { ordered: s.ordered });
      store.addAttempt({ at: new Date().toISOString(), course: course.id, topic: lesson.id, prompt: `step${player.index + 1}`, kind: "predict", typed, hits: r.hits, missed: r.missed, mark: null, ms: 0, sitting });
      player.reveal();
      draw();
      const box = panel.querySelector("[data-guess]");
      box.innerHTML = `<div class="guess"><p class="guess-label">You predicted</p>
        <p class="yours">${typed.trim() ? highlight(typed, r.spans) : "<em>(nothing typed)</em>"}</p>
        <p class="verdict">${r.missed.length === 0 ? "✓ You had the key terms." : `Key terms: ${termList(s.terms, r)}`}</p></div>`;
    }

    function go(i) {
      player.go(i);
      store.setPos(lesson.id, { phase: "watch", step: player.index });
      draw();
    }
    function forward() {
      if (player.isPredict(player.index) && !player.revealed) { player.reveal(); draw(); return; }
      if (player.index >= lesson.steps.length - 1) return recallPhase(lesson);
      go(player.index + 1);
    }
    function back() { if (player.index > 0) go(player.index - 1); }

    keyHandler = (e) => {
      if (e.target.closest?.("textarea, input")) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); forward(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
    };
    go(Math.min(start, lesson.steps.length - 1));
  }

  function termList(terms, r) {
    return terms.map((forms, i) => r.hits.includes(i)
      ? `<span class="hit-term">✓ ${esc(forms[0])}</span>`
      : `<span class="miss">✗ ${esc(forms[0])}</span>`).join(" ");
  }

  // ---------- a question card (recall or discuss), used by lessons and review ----------
  function questionCard({ panel, plate, player, it, context = "", onMarked }) {
    const { lesson, item, kind } = it;
    const isPart = kind === "recall" && item.cue && typeof item.cue === "object";
    if (isPart) { plate.hidden = false; player.ask(item.cue.part, item.cue.mask ?? []); }
    else plate.hidden = true;
    const cue = kind === "discuss" ? item.ask : isPart ? item.cue.ask : item.cue;
    here = { topic: lesson.id, where: item.id, about: `${lesson.title}: ${clip(plain(cue), 70)}`, seen: `${plain(cue)} Answer: ${plain(kind === "discuss" ? item.points.map((pt) => pt.text).join(" ") : item.answer)}` };
    const shownAt = Date.now();
    panel.innerHTML = `<div class="card">
      ${context ? `<p class="card-context">${esc(context)}</p>` : ""}
      <p class="cue ${kind}">${inline(cue)}${tagHtml(item.tag)}</p>
      ${kind === "discuss" && item.guide ? `<div class="guide" data-guide><p class="guide-label">Cover these (${item.points.filter((pt) => pt.terms).length} points in the answer script):</p>
        <ul>${item.guide.map((g) => `<li>${inline(g)}</li>`).join("")}</ul></div>` : ""}
      <label class="sr" for="ans">Your answer</label>
      <textarea id="ans" rows="${kind === "discuss" ? 7 : 2}" data-answer placeholder="${kind === "discuss" ? "Write your answer. Ctrl+Enter checks it." : "Type your answer, then press Enter"}"></textarea>
      <p class="dictate-preview" data-dictate-preview aria-live="polite"></p>
      <div class="row">
        <button class="btn primary" data-submit>Check answer</button>
        <button class="btn ghost" data-dictate aria-pressed="false" hidden>Speak answer</button>
      </div>
      <div data-result></div>
    </div>`;
    const ta = panel.querySelector("textarea");
    wireDictation(panel, ta);
    let done = false;
    const submit = () => {
      if (done) return;
      done = true;
      dictation?.stop?.().catch?.(() => {});
      const typed = ta.value;
      ta.readOnly = true;
      ta.hidden = true;
      panel.querySelector("[data-submit]").hidden = true;
      panel.querySelector("[data-dictate]").hidden = true;
      plate.hidden = false;
      player.showAll();
      let hits = [], missed = [], resultHtml;
      if (kind === "discuss") {
        const scored = item.points.filter((pt) => pt.terms);
        const rows = item.points.map((pt) => {
          if (!pt.terms) return `<li class="info"><span class="mark-sign" aria-hidden="true">·</span><span>${inline(pt.text)}${tagHtml(pt.tag)}</span></li>`;
          const r = matchTerms(typed, pt.terms, { ordered: pt.ordered });
          const ok = r.missed.length === 0;
          hits.push(ok); missed.push(...r.missed.map((m) => pt.terms[m][0]));
          return `<li class="${ok ? "got" : "gap"}"><span class="mark-sign">${ok ? "✓" : "✗"}</span>
            <span>${inline(pt.text)}${tagHtml(pt.tag)}${ok ? "" : `<span class="missing">${r.missed.map((m) => `<span class="miss">✗ ${esc(pt.terms[m][0])}</span>`).join(" ")}</span>`}</span></li>`;
        }).join("");
        const all = scored.flatMap((pt) => pt.terms);
        const spans = matchTerms(typed, all).spans;
        resultHtml = `<p class="res-label">Your answer</p><p class="yours">${typed.trim() ? highlight(typed, spans) : "<em>(nothing typed)</em>"}</p>
          <p class="res-label">The answer script (${hits.filter(Boolean).length} of ${scored.length} points)</p><ul class="points">${rows}</ul>`;
        hits = hits.map((ok, i) => (ok ? i : -1)).filter((i) => i >= 0);
      } else {
        const r = matchTerms(typed, item.terms, { ordered: item.ordered });
        hits = r.hits; missed = r.missed.map((m) => item.terms[m][0]);
        resultHtml = `<p class="res-label">Your answer</p><p class="yours">${typed.trim() ? highlight(typed, r.spans) : "<em>(nothing typed)</em>"}</p>
          <p class="res-label">Answer</p><p class="model">${inline(item.answer)}</p>
          <p class="terms">${termList(item.terms, r)}</p>`;
      }
      const today = localDate();
      const state = store.getState(it.key);
      const whenFor = (m) => dayLabel(applyMark(state, m, today, testDate()).due, today);
      const result = panel.querySelector("[data-result]");
      result.innerHTML = `<div class="result" tabindex="-1">${resultHtml}
        <p class="res-label" id="markq">How did you do?</p>
        <div class="marks" role="group" aria-labelledby="markq">${MARKS.map((m) => `<button class="mark mark-${m.mark}" data-mark="${m.mark}">
          <span class="mark-name">${m.label}</span><span class="mark-when">${m.mark === "again" ? "see it again soon" : `back ${esc(whenFor(m.mark))}`}</span>
          <kbd>${m.key}</kbd></button>`).join("")}</div></div>`;
      result.querySelector(".result").focus({ preventScroll: true });
      result.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      const pick = (mark) => {
        const day = localDate();
        store.setState(it.key, applyMark(store.getState(it.key), mark, day, testDate()));
        store.addAttempt({ at: new Date().toISOString(), course: course.id, topic: lesson.id, prompt: item.id, kind, typed, hits, missed, mark, ms: Date.now() - shownAt, sitting: it.sitting ?? "" });
        onMarked(mark);
      };
      result.querySelectorAll("[data-mark]").forEach((b) => b.addEventListener("click", () => pick(b.dataset.mark)));
      keyHandler = (e) => {
        if (e.target.closest?.("textarea:not([readonly]), input")) return;
        const m = MARKS.find((x) => x.key === e.key);
        if (m) { e.preventDefault(); pick(m.mark); }
      };
    };
    panel.querySelector("[data-submit]").addEventListener("click", submit);
    ta.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      if (kind === "discuss" ? (e.ctrlKey || e.metaKey) : !e.shiftKey) { e.preventDefault(); submit(); }
    });
    keyHandler = null;
    if (!touch()) ta.focus();
  }

  // ---------- recall and discuss phases ----------
  function questionPhase(lesson, phase, ids, queue) {
    const kept = (queue ?? []).filter((id) => ids.includes(id));
    const sitting = new Sitting(kept.length ? kept : ids);
    const sittingId = `s${Date.now().toString(36)}`;
    const ui = lessonShell(lesson, "");
    store.setPos(lesson.id, { phase, step: 0, queue: sitting.queue });
    const nextCard = () => {
      if (sitting.done()) return phase === "recall" ? discussPhase(lesson) : finish(lesson);
      const id = sitting.current();
      const it = { ...byKey.get(`${lesson.id}.${id}`), sitting: sittingId };
      const left = sitting.remaining();
      ui.count.textContent = phase === "recall" ? `Recall: ${left} left` : `Exam question: ${left} left`;
      questionCard({
        panel: ui.panel, plate: ui.plate, player: ui.player, it,
        onMarked: (mark) => {
          sitting.mark(id, mark);
          store.setPos(lesson.id, { phase, step: 0, queue: sitting.queue });
          nextCard();
        },
      });
      const stop = document.createElement("button");
      stop.className = "btn ghost stop"; stop.dataset.stop = ""; stop.textContent = "Stop here";
      stop.addEventListener("click", home);
      ui.panel.appendChild(stop);
    };
    nextCard();
  }
  const recallPhase = (lesson, queue) => (lesson.prompts.length ? questionPhase(lesson, "recall", lesson.prompts.map((p) => p.id), queue) : discussPhase(lesson));
  const discussPhase = (lesson, queue) => (lesson.discuss.length ? questionPhase(lesson, "discuss", lesson.discuss.map((d) => d.id), queue) : finish(lesson));

  function finish(lesson) {
    store.setPos(lesson.id, { phase: "done", step: 0 });
    const today = localDate();
    const st = lessonStatus(lesson);
    const dues = st.keys.map((k) => store.getState(k).due).filter(Boolean).sort();
    const next = nextAction();
    setView(`<div class="done plate solo" data-done>
      <h1>${esc(lesson.title)}: done for now</h1>
      <p>You answered every question in this lesson at least once. ${st.learned} of ${st.total} are learned (right on three different days).</p>
      ${dues.length ? `<p class="muted">The first of these comes back ${esc(dayLabel(dues[0], today))}.</p>` : ""}
      <div class="row">${next.kind === "start" ? `<button class="btn primary" data-go="${esc(next.lesson.id)}">Next lesson: ${esc(next.lesson.title)}</button>`
        : next.kind === "review" ? `<button class="btn primary" data-review>Review ${next.due} due</button>` : ""}
        <button class="btn ghost" data-home>Back to topics</button></div></div>`, "done");
    app.querySelector("[data-home]").addEventListener("click", home);
    fillBars(app);
    app.querySelector("[data-go]")?.addEventListener("click", (e) => openLesson(lessons.find((l) => l.id === e.currentTarget.dataset.go)));
    app.querySelector("[data-review]")?.addEventListener("click", review);
  }

  // ---------- review ----------
  function review() {
    const today = localDate();
    const batch = pickReview(items, store.allStates(), today, { size: 10, maxDiscuss: 2 });
    if (!batch.length) return home();
    const sitting = new Sitting(batch);
    const sittingId = `r${Date.now().toString(36)}`;
    let player = null;
    setView(`<div class="lesson review">
      <header class="lesson-bar"><button class="btn ghost small" data-home>Topics</button>
        <span class="fig-tag">Review</span><span class="step-count" data-step-count></span>
        <button class="btn ghost small" data-note>Ask Claude</button></header>
      <figure class="plate figure" data-plate><div class="figbox" data-figure></div><figcaption class="source" data-source></figcaption></figure>
      <section class="panel" data-panel></section></div>`, "review");
    app.querySelector("[data-home]").addEventListener("click", home);
    wireNotes();
    const plate = app.querySelector("[data-plate]"), panel = app.querySelector("[data-panel]");
    cleanup = () => player?.destroy();
    const nextCard = () => {
      if (sitting.done()) {
        const more = dueKeys().length;
        player?.destroy(); player = null;
        plate.hidden = true;
        app.querySelector("[data-step-count]").textContent = "";
        panel.innerHTML = `<div class="card" data-done><h2>Batch done</h2>
          <p>${more ? `${more} more ${more === 1 ? "question is" : "questions are"} due.` : "Nothing else is due right now."}</p>
          <div class="row">${more ? `<button class="btn primary" data-more>One more batch</button>` : ""}<button class="btn ghost" data-home-2>Done</button></div></div>`;
        panel.querySelector("[data-more]")?.addEventListener("click", review);
        panel.querySelector("[data-home-2]").addEventListener("click", home);
        return;
      }
      const key = sitting.current();
      const it = { ...byKey.get(key), sitting: sittingId };
      player?.destroy();
      player = createPlayer(app.querySelector("[data-figure]"), it.lesson);
      app.querySelector("[data-source]").textContent = it.lesson.source;
      app.querySelector("[data-step-count]").textContent = `${sitting.remaining()} left`;
      questionCard({ panel, plate, player, it, context: it.lesson.title, onMarked: (mark) => { sitting.mark(key, mark); nextCard(); } });
    };
    nextCard();
  }

  // ---------- notes: questions for Claude to explain later ----------
  function notesHtml() {
    const open = store.notes();
    if (!open.length) return "";
    return `<h2 class="section">Questions for Claude</h2>
      <ul class="notes" data-notes>${open.map((n) => `<li>
        <div><p class="note-text">${esc(n.text)}</p>${n.about ? `<p class="note-about">${esc(n.about)}</p>` : ""}</div>
        <button class="btn ghost small" data-note-clear="${esc(n.id)}" aria-label="Clear: ${esc(clip(n.text, 60))}">Clear</button></li>`).join("")}</ul>
      <p class="muted small-print">Claude can read these. In a chat, ask Claude to explain your saved questions.</p>`;
  }

  function wireNotes() {
    app.querySelectorAll("[data-note]").forEach((b) => b.addEventListener("click", openNote));
    app.querySelectorAll("[data-note-clear]").forEach((b) => b.addEventListener("click", () => {
      store.clearNote(b.dataset.noteClear);
      if (screen === "home") home();
    }));
  }

  function toast(text) {
    document.querySelector(".toast")?.remove();
    const t = document.createElement("p");
    t.className = "toast"; t.setAttribute("role", "status"); t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  function openNote() {
    const from = { ...here };
    const opener = document.activeElement;
    const dlg = document.createElement("dialog");
    dlg.className = "settings note";
    dlg.innerHTML = `<form method="dialog">
      <h2>Ask Claude later</h2>
      <p class="muted" data-note-about>${from.about ? `From ${esc(from.about)}` : "Not tied to a lesson."}</p>
      <label class="sr" for="note-text">Your question</label>
      <textarea id="note-text" rows="3" data-note-text placeholder="What should Claude explain in more detail?"></textarea>
      <div class="row end"><button type="button" class="btn ghost" data-note-cancel>Cancel</button>
        <button class="btn primary" value="save" data-note-save>Save question</button></div>
    </form>`;
    document.body.appendChild(dlg);
    const ta = dlg.querySelector("textarea");
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); dlg.close("save"); } });
    dlg.querySelector("[data-note-cancel]").addEventListener("click", () => dlg.close(""));
    dlg.addEventListener("close", () => {
      const text = ta.value.trim();
      dlg.remove();
      if (dlg.returnValue === "save" && text) {
        store.addNote({ ...from, text });
        toast("Saved for Claude.");
        if (screen === "home") home();
      }
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
    dlg.showModal();
    ta.focus();
  }

  // ---------- settings ----------
  function settings() {
    const dlg = document.createElement("dialog");
    dlg.className = "settings";
    dlg.innerHTML = `<form method="dialog">
      <h2>Settings</h2>
      <label>Test date <input type="date" name="testDate" value="${esc(testDate() ?? "")}"></label>
      <p class="muted">Your answers are saved to your account so Claude can read them and help you with weak spots. A copy stays on this device.</p>
      <div class="row"><button type="button" class="btn ghost" data-copy>Copy my answers</button></div>
      <p class="muted" data-export-note aria-live="polite"></p>
      <fieldset class="start-over">
        <legend>Start over</legend>
        <p class="muted">Clears your place and your marks so you can retest from step 1. Your past answers stay saved for Claude.</p>
        <label>Topic <select data-reset-topic><option value="*">All topics</option>${lessons.map((l) => `<option value="${esc(l.id)}">${esc(l.title)}</option>`).join("")}</select></label>
        <div class="row"><button type="button" class="btn ghost" data-reset>Start over…</button></div>
        <div class="reset-confirm" data-reset-confirm hidden>
          <p data-reset-q></p>
          <div class="row"><button type="button" class="btn warn" data-reset-yes>Start over</button>
            <button type="button" class="btn ghost" data-reset-no>Cancel</button></div>
        </div>
      </fieldset>
      <div class="row end"><button class="btn primary" value="save">Save</button></div>
    </form>`;
    document.body.appendChild(dlg);
    const pick = dlg.querySelector("[data-reset-topic]"), confirmBox = dlg.querySelector("[data-reset-confirm]");
    const chosen = () => (pick.value === "*" ? lessons : lessons.filter((l) => l.id === pick.value));
    pick.addEventListener("change", () => { confirmBox.hidden = true; });
    dlg.querySelector("[data-reset]").addEventListener("click", () => {
      const one = pick.value === "*" ? null : chosen()[0];
      dlg.querySelector("[data-reset-q]").textContent = one
        ? `Start “${one.title}” over? Its progress goes back to 0%.`
        : `Start all ${lessons.length} topics over? Every topic goes back to 0%, and nothing is left due for review.`;
      confirmBox.hidden = false;
      dlg.querySelector("[data-reset-no]").focus();
    });
    dlg.querySelector("[data-reset-no]").addEventListener("click", () => {
      confirmBox.hidden = true;
      dlg.querySelector("[data-reset]").focus();
    });
    dlg.querySelector("[data-reset-yes]").addEventListener("click", () => {
      const targets = chosen();
      const ids = new Set(targets.map((l) => l.id));
      store.reset({ keys: items.filter((i) => ids.has(i.topic)).map((i) => i.key), lessons: [...ids] });
      dlg.close("reset");
      toast(targets.length === 1 ? `“${targets[0].title}” is back to step 1.` : "Every topic is back to step 1.");
    });
    dlg.querySelector("[data-copy]").addEventListener("click", async () => {
      const note = dlg.querySelector("[data-export-note]");
      try { await navigator.clipboard.writeText(store.exportJson()); note.textContent = "Copied. Paste it into a chat with Claude."; }
      catch { note.textContent = "Copying is blocked here. Ask Claude to read your answers instead."; }
    });
    dlg.addEventListener("close", () => {
      if (dlg.returnValue === "save") {
        const f = new FormData(dlg.querySelector("form"));
        // Saved locally at once; the db copy follows when (if) the db answers.
        store.setMeta({ testDate: f.get("testDate") || null });
      }
      dlg.remove();
      if (screen === "home") home();
    });
    dlg.showModal();
  }

  home();
}
