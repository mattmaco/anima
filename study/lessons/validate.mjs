// Checks a lesson against its diagram before anything is written.
import { matchTerms } from "./runtime/match.mjs";

const TAGS = new Set(["worked-out", "not-on-slides", "textbook"]);
const PART_LISTS = ["show", "hide", "focus", "flow", "pulse"];
const REQUIRED = ["id", "order", "title", "questions", "source", "steps", "prompts", "discuss"];

export function partsOf(svgText) {
  return new Set([...String(svgText).matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]));
}

function viewBoxWidth(svgText) {
  const m = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+[\d.]+\s*"/.exec(svgText);
  return m ? Number(m[1]) : null;
}

function termErrors(where, terms, ownText, errors) {
  if (!Array.isArray(terms) || terms.length === 0) { errors.push(`${where}: no terms`); return; }
  terms.forEach((forms, i) => {
    if (!Array.isArray(forms) || forms.length === 0) { errors.push(`${where}: term ${i + 1} has no forms`); return; }
    if (matchTerms(ownText, [forms]).hits.length !== 1) errors.push(`${where}: term ${forms.join(" / ")} is not in its own text "${ownText}"`);
  });
}

function tagError(where, tag, errors) {
  if (tag !== undefined && !TAGS.has(tag)) errors.push(`${where}: unknown tag "${tag}" (use worked-out, not-on-slides or textbook)`);
}

function stepErrors(step, i, lesson, parts, errors, nested = false) {
  const where = `step ${i + 1}${nested ? " (then)" : ""}`;
  if (step.predict !== undefined) {
    if (nested) { errors.push(`${where}: a predict's then cannot be another predict`); return; }
    if (!step.then) { errors.push(`${where}: predict needs then`); return; }
    partErrors(where, step, lesson, parts, errors);
    termErrors(`${where} predict`, step.terms, step.then.say ?? "", errors);
    stepErrors(step.then, i, lesson, parts, errors, true);
    return;
  }
  if (typeof step.say !== "string" || !step.say.trim()) errors.push(`${where}: missing say`);
  partErrors(where, step, lesson, parts, errors);
  tagError(where, step.tag, errors);
}

// Parts and state a step (or a predict, before its reveal) puts on the diagram.
function partErrors(where, step, lesson, parts, errors) {
  for (const key of PART_LISTS) for (const p of step[key] ?? []) if (!parts.has(p)) errors.push(`${where}: ${key} names missing part "${p}"`);
  if (step.state !== undefined && !(lesson.states && step.state in lesson.states)) errors.push(`${where}: unknown state "${step.state}"`);
}

export function validateLesson(lesson, svgText) {
  const errors = [];
  for (const key of REQUIRED) if (lesson[key] === undefined) errors.push(`missing field: ${key}`);
  tagError("lesson", lesson.tag, errors);
  const parts = partsOf(svgText);

  const vbw = viewBoxWidth(svgText);
  if (!vbw) errors.push("diagram: svg needs a viewBox");
  else {
    const floor = (12 * vbw) / 360;
    for (const m of String(svgText).matchAll(/font-size(?:="|:\s*)([\d.]+)/g)) {
      if (Number(m[1]) < floor - 1e-9) errors.push(`diagram: font-size ${m[1]} is under ${floor.toFixed(1)} (12 px at a 390 px page)`);
    }
  }

  for (const [name, st] of Object.entries(lesson.states ?? {})) {
    for (const p of Object.keys(st)) if (!parts.has(p)) errors.push(`state ${name}: missing part "${p}"`);
  }

  (lesson.steps ?? []).forEach((step, i) => stepErrors(step, i, lesson, parts, errors));
  if (lesson.rest !== undefined && !(lesson.states && lesson.rest in lesson.states)) errors.push(`rest: unknown state "${lesson.rest}"`);

  const ids = new Set();
  const seeId = (id, kind) => {
    if (!id) { errors.push(`${kind}: missing id`); return; }
    if (ids.has(id)) errors.push(`${kind} ${id}: duplicate id`);
    ids.add(id);
  };

  for (const p of lesson.prompts ?? []) {
    seeId(p.id, "prompt");
    if (p.cue && typeof p.cue === "object") {
      if (!parts.has(p.cue.part)) errors.push(`prompt ${p.id}: cue names missing part "${p.cue.part}"`);
      if (!p.cue.ask) errors.push(`prompt ${p.id}: cue needs ask`);
      for (const m of p.cue.mask ?? []) if (!parts.has(m)) errors.push(`prompt ${p.id}: cue mask names missing part "${m}"`);
    } else if (typeof p.cue !== "string" || !p.cue) errors.push(`prompt ${p.id}: missing cue`);
    if (typeof p.answer !== "string") errors.push(`prompt ${p.id}: missing answer`);
    termErrors(`prompt ${p.id}`, p.terms, p.answer ?? "", errors);
    tagError(`prompt ${p.id}`, p.tag, errors);
  }

  for (const d of lesson.discuss ?? []) {
    seeId(d.id, "discuss");
    if (!d.ask) errors.push(`discuss ${d.id}: missing ask`);
    if (d.guide !== undefined && !(Array.isArray(d.guide) && d.guide.length && d.guide.every((g) => typeof g === "string" && g.trim())))
      errors.push(`discuss ${d.id}: guide must be a list of short cues to cover`);
    if (!Array.isArray(d.points) || !d.points.length) { errors.push(`discuss ${d.id}: no points`); continue; }
    d.points.forEach((pt, i) => {
      // A "not on slides" point is shown for completeness but never scored, so it may carry no terms.
      if (!(pt.tag === "not-on-slides" && pt.terms === undefined)) termErrors(`discuss ${d.id} point ${i + 1}`, pt.terms, pt.text ?? "", errors);
      tagError(`discuss ${d.id} point ${i + 1}`, pt.tag, errors);
    });
  }
  return errors;
}

export function validateCourse(lessons) {
  const errors = [];
  const ids = new Set(), orders = new Set();
  for (const l of lessons) {
    if (ids.has(l.id)) errors.push(`duplicate lesson id ${l.id}`);
    if (orders.has(l.order)) errors.push(`duplicate lesson order ${l.order}`);
    ids.add(l.id); orders.add(l.order);
  }
  return errors;
}
