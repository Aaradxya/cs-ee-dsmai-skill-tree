// Unified Compute Map — overview ("world map"): one tile per lane, roads = required prerequisites between lanes.
// Tile positions come from scripts/build.mjs (ELK layered on the lane graph). app.js owns the state and calls
// init() once and render() after every change.
window.SkillTreeOverview = (() => {
  "use strict";

  let api = null;
  let D = null;
  const tiles = new Map();
  let stage = null;
  let roadsG = null;
  let labelsG = null;
  let caption = null;
  let focusLane = null;
  let pinnedLane = null;
  let hoverTimer = null;
  let pinnedBar = null;
  let axisEl = null;
  let tierBounds = null; // { foundations, intermediate, advanced } in graph X
  let area = null; // the pan / zoom viewport (.ov-scroll)
  let pz = null; // Panzoom on wide screens; phones get a plain scrolling list instead
  let fitted = false;
  let moved = false;
  let downAt = null;
  const SVGNS = "http://www.w3.org/2000/svg";

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
    return n;
  };
  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const shortName = (lane) => lane.short || lane.en || lane.name;
  const laneTitle = (lane) => lane.en || lane.name;

  // Ports: spread a tile's outgoing roads along its right edge and incoming ones along its left edge,
  // each sorted by the other end's height, so roads leave and arrive without crossing at the tile.
  function roadGeometry() {
    const R = new Map(D.overview.regions.map((r) => [r.lane, r]));
    const { headH } = D.overview.tile;
    const ports = new Map();
    const assign = (lane, side, list) => {
      const r = R.get(lane);
      list.sort((a, b) => a.other.y + a.other.h / 2 - (b.other.y + b.other.h / 2));
      const top = r.y + headH;
      const span = r.h - headH - 20;
      list.forEach((it, i) => ports.set(`${it.key}|${side}`, top + (span * (i + 1)) / (list.length + 1)));
    };
    for (const r of D.overview.regions) {
      const out = D.overview.roads.filter((x) => x.from === r.lane).map((x) => ({ key: `${x.from}>${x.to}`, other: R.get(x.to) }));
      const inc = D.overview.roads.filter((x) => x.to === r.lane).map((x) => ({ key: `${x.from}>${x.to}`, other: R.get(x.from) }));
      assign(r.lane, "out", out);
      assign(r.lane, "in", inc);
    }
    return D.overview.roads.map((road) => {
      const a = R.get(road.from);
      const b = R.get(road.to);
      const key = `${road.from}>${road.to}`;
      const sy = ports.get(`${key}|out`);
      const ty = ports.get(`${key}|in`);
      let d;
      let mid;
      if (b.x > a.x) { // forward: right edge → left edge
        const sx = a.x + a.w;
        const tx = b.x - 3;
        const dx = Math.max(36, (tx - sx) / 2);
        d = `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}`;
        mid = { x: (sx + tx) / 2, y: (sy + ty) / 2 };
      } else if (b.x < a.x) { // backward (weak, shown on focus only): left edge → right edge
        const sx = a.x;
        const tx = b.x + b.w + 3;
        d = `M${sx},${sy} C${sx - 60},${sy} ${tx + 60},${ty} ${tx},${ty}`;
        mid = { x: (sx + tx) / 2, y: (sy + ty) / 2 };
      } else { // same column: bulge out to the right
        const sx = a.x + a.w;
        const tx = b.x + b.w + 3;
        d = `M${sx},${sy} C${sx + 70},${sy} ${tx + 70},${ty} ${tx},${ty}`;
        mid = { x: sx + 52, y: (sy + ty) / 2 };
      }
      return { ...road, key, d, mid, forward: b.x > a.x };
    });
  }

  function build() {
    const wrap = document.querySelector("#ov-wrap");
    stage = wrap.querySelector(".ov-stage");
    area = wrap.querySelector(".ov-scroll");
    caption = wrap.querySelector("#ov-caption");
    caption.textContent = caption.dataset.idle; // filled from the start so the map area keeps one height
    const { width, height, tile } = D.overview;
    Object.assign(stage.style, { width: `${width}px`, height: `${height}px` });

    const svg = svgEl("svg", { class: "ov-roads", width, height, "aria-hidden": "true" });
    const defs = svgEl("defs");
    for (const lane of D.lanes) {
      const m = svgEl("marker", {
        id: `ov-arr-${lane.id}`, viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "11", markerHeight: "11",
        markerUnits: "userSpaceOnUse", orient: "auto",
      });
      m.append(svgEl("path", { d: "M0 1L10 5L0 9z", fill: lane.color }));
      defs.append(m);
    }
    svg.append(defs);
    roadsG = svgEl("g");
    labelsG = svgEl("g", { class: "ov-labels" });
    svg.append(roadsG, labelsG);
    stage.append(svg);

    const laneById = new Map(D.lanes.map((l) => [l.id, l]));
    for (const road of roadGeometry()) {
      const p = svgEl("path", {
        d: road.d, class: `ov-road${road.dominant && road.count >= 3 ? " major" : ""}${road.forward ? "" : " back"}`,
        stroke: laneById.get(road.from).color, "stroke-width": String(Math.min(9, 1.2 + road.count * 0.75)),
        "marker-end": `url(#ov-arr-${road.from})`,
      });
      p.dataset.from = road.from;
      p.dataset.to = road.to;
      p._road = road;
      roadsG.append(p);
    }

    // tiles in reading order (column, then top to bottom) so Tab follows the map
    const regions = [...D.overview.regions].sort((a, b) => a.layer - b.layer || a.y - b.y);
    for (const r of regions) {
      const lane = laneById.get(r.lane);
      const members = D.skills.filter((s) => s.lane === r.lane);
      const sx = tile.miniScale;
      const sy = tile.miniScaleY;
      const rw = D.meta.card.w * sx;
      const rh = Math.max(3, D.meta.card.h * sy - 1);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const s of members) {
        const x1 = s.x * sx;
        const y1 = s.y * sy;
        minX = Math.min(minX, x1);
        minY = Math.min(minY, y1);
        maxX = Math.max(maxX, x1 + rw);
        maxY = Math.max(maxY, y1 + rh);
      }
      const pad = 2;
      if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = r.w - 2 * tile.padX; maxY = 40; }
      const vbX = (minX - pad).toFixed(1);
      const vbY = (minY - pad).toFixed(1);
      const vbW = Math.max(10, maxX - minX + pad * 2).toFixed(1);
      const vbH = Math.max(10, maxY - minY + pad * 2).toFixed(1);
      const mini = svgEl("svg", {
        class: "rg-mini",
        viewBox: `${vbX} ${vbY} ${vbW} ${vbH}`,
        preserveAspectRatio: "xMidYMid meet",
        "aria-hidden": "true",
      });
      const rects = new Map();
      const sid = new Set(members.map((s) => s.id));
      for (const s of members) {
        for (const q of s.required) {
          if (!sid.has(q.id)) continue;
          const a = members.find((m) => m.id === q.id);
          mini.append(svgEl("line", {
            class: "mini-edge",
            x1: (a.x + D.meta.card.w) * sx, y1: (a.y + D.meta.card.h / 2) * sy,
            x2: s.x * sx, y2: (s.y + D.meta.card.h / 2) * sy,
          }));
        }
      }
      for (const s of members) {
        const rect = svgEl("rect", {
          x: s.x * sx, y: s.y * sy, rx: 1.5,
          width: rw, height: rh,
        });
        rects.set(s.id, rect);
        mini.append(rect);
      }
      const dXl = window.CROSSLINKS_DATA?.byDomain?.[r.lane];
      const xlText = dXl && (dXl.cs2023KAs.length || dXl.plan2yrTopics.length || dXl.dsmaiCount)
        ? [
            dXl.cs2023KAs.length ? `CS2023:${dXl.cs2023KAs.length} KA` : "",
            dXl.plan2yrTopics.length ? `Plan:${dXl.plan2yrTopics.length}` : "",
            dXl.dsmaiCount ? `DSMAI:${dXl.dsmaiCount}` : "",
          ].filter(Boolean).join(" · ")
        : "";
      const main = el("button", {
        class: "rg-main",
        onclick: () => { if (!moved) pinLane(r.lane); },
      },
        el("span", { class: "rg-swatch", "aria-hidden": "true" }),
        el("span", { class: "rg-titles" },
          el("span", { class: "rg-name" }, laneTitle(lane)),
          xlText ? el("span", { class: "rg-xlinks" }, xlText) : null));
      const openBtn = el("button", {
        type: "button",
        class: "rg-open-btn",
        title: `Open ${laneTitle(lane)} in Skill Map`,
        onclick: (e) => { e.stopPropagation(); api.enterLane(r.lane); },
      }, "Open in Skill Map →");
      const badge = el("span", { class: "rg-badge" });
      const bar = el("span", { class: "rg-bar", "aria-hidden": "true" }, el("span", { class: "rg-bar-fill" }));
      const progText = el("span", { class: "rg-prog-text" });
      const next = el("div", { class: "rg-next" });
      const box = el("article", {
        class: "region" + (lane.optional ? " opt" : ""),
        style: `--dc:${lane.color};left:${r.x}px;top:${r.y}px;width:${r.w}px;min-height:${r.h}px;--order:${r.layer}`,
        "data-lane": r.lane,
      }, main, openBtn, el("div", { class: "rg-mini-wrap" }, mini), el("div", { class: "rg-foot" }, el("div", { class: "rg-prog" }, badge, bar, progText), next));
      box.addEventListener("pointerenter", () => {
        clearTimeout(hoverTimer);
        hoverTimer = null;
        if (!pinnedLane) setFocus(r.lane);
      });
      box.addEventListener("pointerleave", () => {
        if (pinnedLane) return;
        scheduleHoverClear();
      });
      box.addEventListener("dblclick", (e) => {
        if (e.target.closest(".rg-next-btn, .rg-open-btn")) return;
        api.enterLane(r.lane);
      });
      box.addEventListener("focusin", () => { if (!pinnedLane) setFocus(r.lane); if (pz) ensureTileVisible(r); });
      box.addEventListener("focusout", (e) => { if (!pinnedLane && !box.contains(e.relatedTarget)) scheduleHoverClear(); });
      tiles.set(r.lane, { box, main, openBtn, badge, bar, progText, next, rects, members, lane });
      stage.append(box);
    }

    axisEl = wrap.querySelector("#ov-axis");
    computeTierBounds();
    pinnedBar = el("div", { class: "ov-pinned-bar", hidden: true });
    wrap.querySelector("#ov-stage-wrap")?.append(pinnedBar);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && pinnedLane) unpinLane();
    });
    document.addEventListener("click", (e) => {
      if (!pinnedLane) return;
      if (e.target.closest(".region, .er-rail, .ov-pinned-bar")) return;
      unpinLane();
    });
    // Same handling as the skill map: wheel zooms, drag pans, a press that moved > 5px is a pan and not a click.
    area.addEventListener("wheel", (e) => { if (!pz) return; e.preventDefault(); pz.zoomWithWheel(e); }, { passive: false });
    area.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; moved = false; }, true);
    area.addEventListener("pointermove", (e) => {
      if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) moved = true;
    }, true);
    area.addEventListener("pointerup", () => { downAt = null; }, true);
    area.addEventListener("click", (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
    // focusing an off-screen tile (Tab) would scroll this overflow:hidden box; undo it, focusin pans instead
    area.addEventListener("scroll", () => { if (pz) { area.scrollTop = 0; area.scrollLeft = 0; } updateTierHeaders(); });
    wrap.querySelector("#ov-zoom-in").addEventListener("click", () => pz?.zoomIn());
    wrap.querySelector("#ov-zoom-out").addEventListener("click", () => pz?.zoomOut());
    window.addEventListener("resize", () => { fit(); updateTierHeaders(); });
  }

  function scheduleHoverClear() {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      if (pinnedLane) return;
      if (window.SkillTreeEdgeRails?.isPointerInside?.()) return;
      if (stage?.querySelector(".region:hover")) return;
      setFocus(null);
    }, 300);
  }

  function pinLane(laneId) {
    clearTimeout(hoverTimer);
    hoverTimer = null;
    pinnedLane = laneId;
    for (const [id, t] of tiles) t.box.classList.toggle("pinned", id === laneId);
    setFocus(laneId);
    renderPinnedBar();
  }

  function unpinLane() {
    pinnedLane = null;
    for (const t of tiles.values()) t.box.classList.remove("pinned");
    renderPinnedBar();
    setFocus(null);
  }

  function renderPinnedBar() {
    if (!pinnedBar) return;
    if (!pinnedLane) {
      pinnedBar.hidden = true;
      pinnedBar.replaceChildren();
      return;
    }
    const lane = D.lanes.find((l) => l.id === pinnedLane);
    pinnedBar.replaceChildren(
      el("span", { class: "ov-pin-dot", style: `background:${lane?.color || "var(--accent)"}` }),
      el("span", { class: "ov-pin-name" }, `Pinned: ${lane ? laneTitle(lane) : pinnedLane}`),
      el("button", {
        type: "button",
        class: "btn small primary",
        onclick: () => { const id = pinnedLane; if (id) api.enterLane(id); },
      }, "Open in Skill Map →"),
      el("button", {
        type: "button",
        class: "icon-btn ov-pin-close",
        "aria-label": "Unpin domain",
        title: "Unpin (Esc)",
        onclick: () => unpinLane(),
      }, "×")
    );
    pinnedBar.hidden = false;
  }

  function computeTierBounds() {
    const byLayer = new Map();
    for (const [laneId, t] of tiles) {
      const r = D.overview.regions.find((x) => x.lane === laneId);
      if (!r) continue;
      const x = parseFloat(t.box.style.left) || r.x;
      const w = parseFloat(t.box.style.width) || r.w;
      if (!byLayer.has(r.layer)) byLayer.set(r.layer, { min: x, max: x + w });
      else {
        const b = byLayer.get(r.layer);
        b.min = Math.min(b.min, x);
        b.max = Math.max(b.max, x + w);
      }
    }
    const layers = [...byLayer.keys()].sort((a, b) => a - b);
    if (!layers.length) return;
    const f = byLayer.get(layers[0]);
    const m = byLayer.get(layers[Math.floor((layers.length - 1) / 2)]);
    const a = byLayer.get(layers[layers.length - 1]);
    tierBounds = {
      foundations: (f.min + f.max) / 2,
      intermediate: (m.min + m.max) / 2,
      advanced: (a.min + a.max) / 2,
    };
  }

  function updateTierHeaders() {
    if (!axisEl || !stage || !tierBounds || axisEl.offsetParent === null) return;
    const sr = stage.getBoundingClientRect();
    const ar = axisEl.getBoundingClientRect();
    if (!sr.width || !ar.width) return;
    const zoom = sr.width / D.overview.width;
    const panX = sr.left - ar.left;
    const toggleBtn = axisEl.querySelector("#btn-ov-head");
    const safeLeft = toggleBtn ? (toggleBtn.offsetLeft + toggleBtn.offsetWidth + 10) : 54;
    for (const key of ["foundations", "intermediate", "advanced"]) {
      const lbl = axisEl.querySelector(`[data-tier="${key}"]`);
      if (!lbl) continue;
      let x = tierBounds[key] * zoom + panX;
      if (key === "foundations") {
        x = Math.max(safeLeft + lbl.offsetWidth / 2, x);
      }
      lbl.style.left = `${x.toFixed(1)}px`;
    }
  }

  // Panzoom keeps the default transform-origin (the stage centre c), so screen = c + (p + t − c)·s.
  function panTo(sx, sy, px, py) {
    const s = pz.getScale();
    const { width: W, height: H } = D.overview;
    pz.pan((sx - W / 2) / s + W / 2 - px, (sy - H / 2) / s + H / 2 - py, { animate: false, force: true });
  }
  function ensureTileVisible(r) {
    const a = area.getBoundingClientRect();
    const b = tiles.get(r.lane).box.getBoundingClientRect();
    if (b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom) return;
    panTo(a.width / 2, a.height / 2, r.x + r.w / 2, r.y + r.h / 2);
  }

  function regionText(laneId) {
    const laneById = new Map(D.lanes.map((l) => [l.id, l]));
    const fmt = (list, key) => list.sort((a, b) => b.count - a.count).map((x) => `${shortName(laneById.get(x[key]))} (${x.count})`).join(", ");
    const inc = D.overview.roads.filter((x) => x.to === laneId);
    const out = D.overview.roads.filter((x) => x.from === laneId);
    return {
      needs: inc.length ? `Required prerequisites from: ${fmt(inc, "from")}` : "No prerequisites from other domains — ready to start",
      feeds: out.length ? `Prerequisite for: ${fmt(out, "to")}` : "",
    };
  }

  function setFocus(laneId) {
    focusLane = laneId;
    for (const p of roadsG.children) {
      const on = laneId && (p.dataset.from === laneId || p.dataset.to === laneId);
      p.classList.toggle("on", !!on);
      p.classList.toggle("in", !!on && p.dataset.to === laneId);
      p.classList.toggle("dim", !!laneId && !on);
    }
    for (const [id, t] of tiles) {
      const linked = laneId && (id === laneId || D.overview.roads.some((x) => (x.from === laneId && x.to === id) || (x.to === laneId && x.from === id)));
      t.box.classList.toggle("dim", !!laneId && !linked);
      t.box.classList.toggle("focus", id === laneId);
    }
    labelsG.replaceChildren();
    if (laneId) {
      for (const p of roadsG.children) {
        if (!p.classList.contains("on")) continue;
        const { mid, count } = p._road;
        const g = svgEl("g", { transform: `translate(${mid.x},${mid.y})` });
        g.append(svgEl("circle", { r: 10 }));
        const t = svgEl("text", { "text-anchor": "middle", dy: "4" });
        t.textContent = String(count);
        g.append(t);
        labelsG.append(g);
      }
      const lane = D.lanes.find((l) => l.id === laneId);
      const { needs, feeds } = regionText(laneId);
      caption.textContent = `${laneTitle(lane)}: ${needs}${feeds ? `; ${feeds}` : ""}. Numbers show cross-domain required prerequisite counts.`;
      api.onSelectItem?.("overview", laneId, tiles.get(laneId)?.box);
    } else {
      caption.textContent = caption.dataset.idle;
      api.onClearSelection?.();
    }
  }

  function render() {
    const plan = new Set(api.planIds());
    for (const [laneId, t] of tiles) {
      let lit = 0;
      let avail = 0;
      let inPlan = 0;
      for (const s of t.members) {
        const st = api.status(s.id);
        t.rects.get(s.id).setAttribute("class", `mini-${st}${plan.has(s.id) && st !== "lit" ? " plan" : ""}`);
        if (st === "lit") lit++;
        if (st === "avail") avail++;
        if (plan.has(s.id) && st !== "lit") inPlan++;
      }
      const n = t.members.length;
      const st = lit === n ? "done" : avail ? "open" : "locked";
      t.box.classList.remove("done", "open", "locked");
      t.box.classList.add(st);
      t.box.classList.toggle("in-plan", inPlan > 0);
      t.box.classList.toggle("off-plan", plan.size > 0 && inPlan === 0);
      t.bar.firstChild.style.width = `${(100 * lit) / n}%`;
      t.progText.textContent = `${lit}/${n}${inPlan ? ` · Plan ${inPlan}` : ""}`;
      t.progText.title = `Completed ${lit} / ${n}, available now: ${avail}${inPlan ? `, ${inPlan} in current plan` : ""}`;
      t.badge.innerHTML = st === "done" ? `${api.icon("lit")}<span>Done</span>` : st === "open" ? `${api.icon("avail")}<span>Ready to start</span>` : `${api.icon("locked")}<span>Locked</span>`;

      const { needs } = regionText(laneId);
      const firstAvail = t.members.filter((s) => api.status(s.id) === "avail").sort((a, b) => b.reach - a.reach || a.step - b.step)[0];
      if (st === "done") t.next.replaceChildren(el("span", { class: "rg-note" }, "All skills in this domain are completed"));
      else if (firstAvail) {
        t.next.replaceChildren(el("button", { class: "rg-next-btn", onclick: (e) => { e.stopPropagation(); api.pickSkill(firstAvail.id); } },
          el("span", { class: "rg-next-k" }, "Next"), el("span", { class: "rg-next-name" }, firstAvail.en || firstAvail.name), el("span", { "aria-hidden": "true" }, "→")));
      } else {
        const laneById = new Map(D.lanes.map((l) => [l.id, l]));
        const from = D.overview.roads.filter((x) => x.to === laneId).sort((a, b) => b.count - a.count)
          .filter((x) => api.laneProgress(x.from) < 1).slice(0, 3).map((x) => shortName(laneById.get(x.from)));
        t.next.replaceChildren(el("span", { class: "rg-note" }, from.length ? `Start with: ${from.join(", ")}` : "Complete required prerequisites in earlier domains first"));
      }
      t.main.setAttribute("aria-label", `Enter ${laneTitle(t.lane)} map. ${n} skills, ${lit} completed, ${avail} available now. ${needs}.`);
    }
    if (focusLane) setFocus(focusLane);
  }

  // Wide screens: the whole map in view, then wheel / buttons / keys zoom it like the skill map.
  // Phones: a plain list that scrolls natively (Panzoom would swallow the touch scroll).
  function fit() {
    if (document.querySelector("#ov-wrap").hidden) { fitted = false; return; }
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    stage.classList.toggle("list", narrow);
    if (narrow) {
      if (pz) { pz.resetStyle(); pz.destroy(); pz = null; }
      stage.style.transform = "";
      fitted = true;
      return;
    }
    const created = !pz;
    if (created) {
      pz = window.Panzoom(stage, { canvas: true, maxScale: 2, minScale: 0.3, step: 0.2, cursor: "" });
      stage.addEventListener("panzoomchange", () => { updateTierHeaders(); api.onPanZoom?.(); });
    }
    const place = () => {
      const { width, height } = D.overview;
      const r = area.getBoundingClientRect();
      pz.zoom(Math.max(0.4, Math.min(0.9, (r.width - 32) / width, (r.height - 20) / height)), { animate: false, force: true });
      panTo(r.width / 2, 10, width / 2, 0);
      updateTierHeaders();
      fitted = true;
    };
    // a new Panzoom queues setTimeout(() => pan(startX, startY)); place the map after it or it gets reset
    if (created) setTimeout(place); else place();
  }
  // Returning to the overview keeps the zoom the user left it at.
  const show = () => { if (!fitted) fit(); };

  function focusRegion(laneId) {
    show();
    const t = tiles.get(laneId);
    if (!t) return;
    t.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    t.classList.remove("flash-highlight");
    requestAnimationFrame(() => {
      t.classList.add("flash-highlight");
      setTimeout(() => t.classList.remove("flash-highlight"), 2000);
    });
  }

  return {
    init(a) {
      api = a;
      D = a.data;
      build();
      render();
    },
    render,
    fit,
    show,
    focusRegion,
    onPopoverLeave: () => { if (!pinnedLane) scheduleHoverClear(); },
    clearPin: unpinLane,
    isPinned: () => !!pinnedLane,
    zoomIn: () => pz?.zoomIn(),
    zoomOut: () => pz?.zoomOut(),
  };
})();
