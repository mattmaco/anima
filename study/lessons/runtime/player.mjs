// Steps a hand-drawn diagram: parts fade in, move, recolour, dim, pulse, and dots flow along paths.
// Every step renders cumulatively from step 0, so Back works without undo logic.
const NS = "http://www.w3.org/2000/svg";
const LISTS = ["show", "hide", "focus", "flow", "pulse"];

export function createPlayer(host, lesson) {
  host.innerHTML = lesson.svg;
  const svg = host.querySelector("svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Diagram: ${lesson.title}`);
  svg.classList.add("lp");
  const parts = new Map();
  for (const el of svg.querySelectorAll("[data-part]")) {
    const name = el.getAttribute("data-part");
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name).push(el);
  }
  const steps = lesson.steps;
  const states = lesson.states ?? {};
  const everShown = new Set();
  for (const s of steps) for (const p of [...(s.show ?? []), ...(s.then?.show ?? [])]) everShown.add(p);

  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const flowLayer = document.createElementNS(NS, "g");
  flowLayer.setAttribute("class", "lp-flow");
  flowLayer.setAttribute("aria-hidden", "true");
  svg.appendChild(flowLayer);
  let raf = 0, runs = [], index = 0, revealed = false, badge = null;

  const effective = (i, includeThen) => {
    const s = steps[i];
    if (!s) return null;
    if (s.predict !== undefined) return includeThen ? s.then : s;
    return s;
  };

  function stopFlow() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; runs = [];
    flowLayer.textContent = "";
  }

  function startFlow(names) {
    stopFlow();
    if (reduce || !names?.length) return;
    for (const name of names) for (const el of parts.get(name) ?? []) {
      const path = el.tagName.toLowerCase() === "path" ? el : el.querySelector("path");
      if (!path) continue;
      let len = 0;
      try { len = path.getTotalLength(); } catch { continue; }
      if (len < 20) continue;
      const n = Math.max(1, Math.min(3, Math.round(len / 120)));
      for (let k = 0; k < n; k++) {
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("r", "4.5");
        c.setAttribute("class", "lp-dot");
        flowLayer.appendChild(c);
        runs.push({ path, len, c, ph: k / n, per: Math.max(1.2, len / 90) });
      }
    }
    if (!runs.length) return;
    const tick = (t) => {
      if (document.hidden) { raf = requestAnimationFrame(tick); return; }
      for (const r of runs) {
        const u = ((t / 1000 / r.per) + r.ph) % 1;
        const p = r.path.getPointAtLength(u * r.len);
        r.c.setAttribute("cx", p.x.toFixed(1));
        r.c.setAttribute("cy", p.y.toFixed(1));
        r.c.style.opacity = Math.min(1, u / 0.12, (1 - u) / 0.12).toFixed(2);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function applyState(name) {
    const st = name ? states[name] ?? {} : {};
    for (const [part, els] of parts) {
      const s = st[part] ?? {};
      for (const el of els) {
        const moves = s.dx || s.dy || (s.sx ?? 1) !== 1 || (s.sy ?? 1) !== 1;
        el.style.transform = moves ? `translate(${s.dx ?? 0}px, ${s.dy ?? 0}px) scale(${s.sx ?? 1}, ${s.sy ?? 1})` : "";
        el.style.opacity = s.opacity ?? "";
        for (const target of [el, ...el.querySelectorAll("[data-fill]")]) target.style.fill = s.fill ?? "";
        el.classList.toggle("lp-gone", !!s.hidden);
      }
    }
  }

  function render(i, withThen) {
    const visible = new Set([...parts.keys()].filter((p) => !everShown.has(p)));
    let state = null;
    for (let k = 0; k <= i; k++) {
      const s = steps[k];
      // A predict's own fields set the picture before its reveal; its then is layered on top once revealed.
      const layers = s.predict !== undefined ? [s, k < i || withThen ? s.then : null] : [s];
      for (const l of layers) {
        if (!l) continue;
        for (const p of l.show ?? []) visible.add(p);
        for (const p of l.hide ?? []) visible.delete(p);
        if (l.state !== undefined) state = l.state;
      }
    }
    const cur = effective(i, withThen) ?? {};
    const focus = new Set(cur.focus ?? []);
    const pulse = new Set(cur.pulse ?? []);
    for (const [name, els] of parts) for (const el of els) {
      el.classList.toggle("lp-hidden", !visible.has(name));
      el.classList.toggle("lp-dim", focus.size > 0 && !focus.has(name));
      el.classList.remove("lp-pulse", "lp-ask");
      if (pulse.has(name)) { void el.getBoundingClientRect(); el.classList.add("lp-pulse"); }
    }
    applyState(state);
    startFlow(cur.flow);
  }

  function clearBadge() { badge?.remove(); badge = null; }

  // The finished diagram, at rest: no step focus, pulse or flow dots (used for recall cues and answers).
  // A lesson that ends on a mutant can name a rest state, so cues and answers use the normal diagram.
  function still() {
    clearBadge();
    render(steps.length - 1, true);
    if (lesson.rest !== undefined) applyState(lesson.rest);
    stopFlow();
    for (const els of parts.values()) for (const el of els) el.classList.remove("lp-dim", "lp-pulse", "lp-ask");
  }

  const player = {
    get index() { return index; },
    get count() { return steps.length; },
    get revealed() { return revealed; },
    isPredict: (i) => steps[i]?.predict !== undefined,
    go(i) {
      index = Math.max(0, Math.min(steps.length - 1, i));
      revealed = false;
      clearBadge();
      render(index, false);
    },
    reveal() {
      if (!player.isPredict(index)) return;
      revealed = true;
      render(index, true);
    },
    // Recall cue: show the finished diagram, dim all but one part, hide its labels and mark it "?".
    ask(part, mask = []) {
      still();
      for (const [name, els] of parts) for (const el of els) {
        el.classList.toggle("lp-dim", name !== part);
        el.classList.toggle("lp-ask", name === part || mask.includes(name));
      }
      const el = parts.get(part)?.[0];
      if (!el) return;
      const b = el.getBBox();
      badge = document.createElementNS(NS, "g");
      badge.setAttribute("class", "lp-badge");
      badge.innerHTML = `<circle cx="${b.x + b.width / 2}" cy="${b.y + b.height / 2}" r="15"/><text x="${b.x + b.width / 2}" y="${b.y + b.height / 2 + 6}" text-anchor="middle" font-size="18">?</text>`;
      svg.appendChild(badge);
    },
    showAll() { still(); },
    destroy() { stopFlow(); clearBadge(); },
  };
  return player;
}

export { LISTS };
