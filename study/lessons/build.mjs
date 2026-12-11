// node study/lessons/build.mjs <courseDir> [--out <dir>]
// Validates a course folder and writes a static site: index.html, course.js, runtime/*.js, style.css.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { esc } from "./runtime/text.mjs";
import { validateCourse, validateLesson } from "./validate.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));

async function importFresh(file) {
  return (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)).default;
}

export async function loadCourse(dir) {
  const course = await importFresh(join(dir, "course.mjs"));
  const root = join(dir, "lessons");
  const lessons = [];
  for (const name of readdirSync(root).sort()) {
    const file = join(root, name, "lesson.mjs");
    if (!existsSync(file)) continue;
    const lesson = await importFresh(file);
    const svg = readFileSync(join(root, name, lesson.diagram ?? "diagram.svg"), "utf8");
    lessons.push({ ...lesson, folder: name, svg });
  }
  lessons.sort((a, b) => a.order - b.order);
  return { course, lessons };
}

export async function buildCourse(dir, outDir) {
  const { course, lessons } = await loadCourse(dir);
  const errors = [];
  for (const l of lessons) for (const e of validateLesson(l, l.svg)) errors.push(`${l.folder}: ${e}`);
  errors.push(...validateCourse(lessons));
  if (errors.length) throw new Error(`lesson build failed:\n${errors.join("\n")}`);

  mkdirSync(join(outDir, "runtime"), { recursive: true });
  for (const f of readdirSync(join(HERE, "runtime"))) {
    if (!f.endsWith(".mjs")) continue;
    const src = readFileSync(join(HERE, "runtime", f), "utf8").replace(/(from\s+["'][^"']+)\.mjs(["'])/g, "$1.js$2");
    writeFileSync(join(outDir, "runtime", f.replace(/\.mjs$/, ".js")), src);
  }
  const css = join(HERE, "style.css");
  if (existsSync(css)) copyFileSync(css, join(outDir, "style.css"));
  const data = { course, lessons: lessons.map(({ folder, ...l }) => l) };
  writeFileSync(join(outDir, "course.js"), `export default ${JSON.stringify(data)};\n`);
  const search = `${course.title}: diagram lessons for studying. Each topic's diagram builds step by step with one sentence per step and predictions to type, then questions you answer from memory and mark Again, Hard, Good or Easy. Missed questions come back in spaced review batches before the test date.`;
  const html = readFileSync(join(HERE, "index.template.html"), "utf8").replaceAll("{{title}}", esc(course.title)).replaceAll("{{search}}", esc(search));
  writeFileSync(join(outDir, "index.html"), html);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--"));
  if (!dir) { console.error("usage: node study/lessons/build.mjs <courseDir> [--out <dir>]"); process.exit(1); }
  const at = args.indexOf("--out");
  const out = at >= 0 ? args[at + 1] : join(dir, "out");
  try {
    await buildCourse(resolve(dir), resolve(out));
    console.log(`built ${out}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
