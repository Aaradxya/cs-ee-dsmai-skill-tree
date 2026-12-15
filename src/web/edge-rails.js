// Unified Compute Map — Spatial Left/Right Edge Rails with curved SVG connectors.
window.SkillTreeEdgeRails = (() => {
  "use strict";

  const ORDER = ["overview", "map", "dsmai", "cs2023", "plan"];
  const META = {
    overview: { label: "Overview", short: "Overview" },
    map: { label: "Skill Map", short: "Skill Map" },
    dsmai: { label: "DSMAI", short: "DSMAI" },
    cs2023: { label: "CS2023", short: "CS2023" },
    plan: { label: "2-Yr Plan", short: "2-Yr Plan" },
  };
  const STORE = "cs-math-skilltree/edge-rails";
  const SVGNS = "http://www.w3.org/2000/svg";

  let api = null;
  let enabled = true;
  try {
    const saved = localStorage.getItem(STORE);
    if (saved === "0") enabled = false;
  } catch { /* ignore */ }

  let layoutEl = null;
  let leftWrap = null;
  let rightWrap = null;
  let svg = null;
  let toggleBtn = null;

  let currentView = "overview";
  let active = null; // { tab, id, anchor, conns }
  let stripMap = new Map(); // tab -> { side, stripEl, countEl, popEl, pills: [{ id, btn, tab }] }
  let rafId = 0;
  let dsmaiLoopId = 0;
  let topPopZ = 30;
  let pointerInside = false;
  let pinned = false;
  let hoverTimer = null;

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
    return n;
  };

  function readSet(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "null");
      return new Set(Array.isArray(raw?.checked) ? raw.checked : []);
    } catch {
      return new Set();
    }
  }

  function isDone(tab, id) {
    if (tab === "map") return !!api?.isSkillLearned?.(id);
    if (tab === "cs2023") {
      const cs = window.CS2023_DATA;
      if (!cs?.knowledge_areas) return false;
      const set = readSet("cs-math-skilltree/cs2023-v1");
      for (const ka of cs.knowledge_areas) {
        const ku = (ka.knowledge_units || []).find((u) => u.code === id);
        if (!ku) continue;
        const ids = [];
        for (const tier of ["cs_core", "ka_core", "non_core"]) {
          (ku[tier] || []).forEach((_, idx) => ids.push(`t:${ku.code}:${tier}:${idx}`));
        }
        (ku.illustrative_learning_outcomes || []).forEach((_, idx) => ids.push(`o:${ku.code}:${idx}`));
        return ids.length > 0 && ids.every((x) => set.has(x));
      }
      return false;
    }
    if (tab === "plan") {
      const set = readSet("cs-math-skilltree/plan-2yr-v1");
      return ["base", "med", "hard"].every((k) => set.has(`${id}:${k}`));
    }
    return false;
  }

  function getConnections(tab, id) {
    const D = window.CROSSLINKS_DATA;
    const out = { overview: [], map: [], dsmai: [], cs2023: [], plan: [] };
    if (!D || !id) return out;

    const addUnique = (arr, list) => {
      for (const x of list || []) if (x && !arr.includes(x)) arr.push(x);
    };

    if (tab === "overview") {
      const skillIds = Object.entries(D.bySkill || {})
        .filter(([, v]) => v.domainId === id)
        .map(([sid]) => sid);
      out.map = skillIds;
      for (const sid of skillIds) {
        const sxl = D.bySkill[sid];
        if (!sxl) continue;
        addUnique(out.dsmai, sxl.dsmai);
        addUnique(out.cs2023, sxl.cs2023);
        addUnique(out.plan, sxl.plan2yr);
      }
    } else if (tab === "map") {
      const xl = D.bySkill?.[id];
      if (xl) {
        if (xl.domainId) out.overview = [xl.domainId];
        out.dsmai = [...(xl.dsmai || [])];
        out.cs2023 = [...(xl.cs2023 || [])];
        out.plan = [...(xl.plan2yr || [])];
      }
    } else if (tab === "dsmai") {
      const xl = D.byDsmai?.[id];
      if (xl) {
        out.map = [...(xl.skillIds || [])];
        for (const sid of out.map) {
          const dom = D.bySkill?.[sid]?.domainId;
          if (dom && !out.overview.includes(dom)) out.overview.push(dom);
        }
        out.cs2023 = [...(xl.cs2023 || [])];
        out.plan = [...(xl.plan2yr || [])];
      }
    } else if (tab === "cs2023") {
      const xl = D.byCs2023?.[id];
      if (xl) {
        out.map = [...(xl.skillIds || [])];
        for (const sid of out.map) {
          const dom = D.bySkill?.[sid]?.domainId;
          if (dom && !out.overview.includes(dom)) out.overview.push(dom);
        }
        out.dsmai = [...(xl.dsmai || [])];
        out.plan = [...(xl.plan2yr || [])];
      }
    } else if (tab === "plan") {
      const xl = D.byPlan?.[id];
      if (xl) {
        out.map = [...(xl.skillIds || [])];
        for (const sid of out.map) {
          const dom = D.bySkill?.[sid]?.domainId;
          if (dom && !out.overview.includes(dom)) out.overview.push(dom);
        }
        out.dsmai = [...(xl.dsmai || [])];
        out.cs2023 = [...(xl.cs2023 || [])];
      }
    }
    return out;
  }

  function labelFor(tab, id) {
    const D = window.CROSSLINKS_DATA;
    if (tab === "overview") {
      const lane = window.SKILLTREE?.lanes?.find((l) => l.id === id);
      return `${id} · ${lane ? (lane.short || lane.en || lane.name) : id}`;
    }
    if (tab === "map") return `${id} · ${D?.labels?.skill?.[id] || id}`;
    if (tab === "cs2023") return `${id} · ${D?.labels?.cs2023?.[id] || id}`;
    if (tab === "plan") return D?.labels?.plan2yr?.[id] || id;
    if (tab === "dsmai") return D?.labels?.dsmai?.[id] || id;
    return id;
  }

  function hashFor(tab, id) {
    if (tab === "overview") return `#overview/${encodeURIComponent(id)}`;
    if (tab === "map") return `#skill/${id}`;
    if (tab === "dsmai") return `#dsmai/${encodeURIComponent(id)}`;
    if (tab === "cs2023") return `#cs2023/${encodeURIComponent(id)}`;
    return `#plan/${encodeURIComponent(id)}`;
  }

  function updateRailOffsets() {
    const idx = ORDER.indexOf(currentView);
    const activeRails = enabled && idx >= 0 && window.innerWidth >= 960;
    let leftCount = 0;
    let rightCount = 0;
    if (activeRails) {
      if (currentView === "plan" || currentView === "cs2023") {
        leftCount = 0;
        rightCount = ORDER.length - 1;
      } else {
        leftCount = idx;
        rightCount = ORDER.length - 1 - idx;
      }
    }
    const leftW = leftCount * 24;
    const rightW = rightCount * 24;
    document.body.style.setProperty("--left-rail-width", `${leftW}px`);
    document.body.style.setProperty("--right-rail-width", `${rightW}px`);
    const frame = document.getElementById("dsmai-frame");
    if (frame?.contentWindow) {
      try { frame.contentWindow.postMessage({ type: "dsmai-rail-offset", right: rightW }, "*"); } catch { /* ignore */ }
    }
  }

  function promotePopover(info) {
    topPopZ += 1;
    info.railEl.style.zIndex = String(topPopZ);
    info.popEl.style.zIndex = String(topPopZ);
  }

  function clampPopovers() {
    if (!layoutEl) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 8;
    for (const side of ["left", "right"]) {
      const openInfos = [];
      for (const info of stripMap.values()) {
        if (info.side === side && !info.popEl.hidden) openInfos.push(info);
      }
      if (!openInfos.length) continue;

      for (const info of openInfos) {
        info.popEl.style.top = "";
        info.popEl.style.bottom = "";
        info.popEl.style.maxHeight = "";
        info.popEl.style.transform = "none";
      }

      const lRect = layoutEl.getBoundingClientRect();
      let topLimit = Math.max(margin, lRect.top + margin);
      if (currentView === "overview" && side === "left") {
        const wsCtl = document.getElementById("ws-controls");
        if (wsCtl && !wsCtl.hidden && wsCtl.offsetParent !== null) {
          const wsr = wsCtl.getBoundingClientRect();
          if (wsr.height > 0) topLimit = Math.max(topLimit, wsr.bottom + 12);
        }
      }
      const botLimit = Math.min(vh - margin, lRect.bottom - margin);
      const availH = Math.max(120, botLimit - topLimit);
      const count = openInfos.length;
      const slotMaxH = Math.max(110, Math.min(460, Math.floor((availH - gap * (count - 1)) / count)));

      let cursorY = topLimit;
      openInfos.forEach((info) => {
        const pop = info.popEl;
        pop.style.maxHeight = `${slotMaxH}px`;
        const railRect = info.railEl.getBoundingClientRect();
        const pr = pop.getBoundingClientRect();
        const popH = Math.min(slotMaxH, pr.height || 140);
        const clampedTop = Math.max(topLimit, Math.min(botLimit - popH, cursorY));
        pop.style.top = `${(clampedTop - railRect.top).toFixed(1)}px`;
        cursorY = clampedTop + popH + gap;

        pop.style.left = "";
        pop.style.right = "";
        const after = pop.getBoundingClientRect();
        if (after.left < margin) {
          const shift = margin - after.left;
          if (side === "left") pop.style.left = `calc(100% + ${6 + shift}px)`;
          else pop.style.right = `calc(100% + ${6 - shift}px)`;
        } else if (after.right > vw - margin) {
          const shift = after.right - (vw - margin);
          if (side === "right") pop.style.right = `calc(100% + ${6 + shift}px)`;
          else pop.style.left = `calc(100% + ${6 - shift}px)`;
        }
      });
    }
  }

  function buildRails() {
    stripMap.clear();
    leftWrap.replaceChildren();
    rightWrap.replaceChildren();
    const idx = ORDER.indexOf(currentView);
    updateRailOffsets();
    if (idx < 0 || !enabled) {
      leftWrap.hidden = true;
      rightWrap.hidden = true;
      return;
    }

    const rightOnly = currentView === "plan" || currentView === "cs2023";
    ORDER.forEach((tab, i) => {
      if (i === idx) return;
      const side = rightOnly ? "right" : (i < idx ? "left" : "right");
      const countEl = el("span", { class: "er-dot" }, "·");
      const stripBtn = el("button", {
        type: "button",
        class: `er-strip tab-${tab}`,
        "aria-label": `${META[tab].label} connections`,
        title: `${META[tab].label} (click to switch tab)`,
        onclick: () => { clear(); api?.navigate?.(`#${tab === "map" ? "map" : tab}`); },
      },
        countEl,
        el("span", { class: "er-lbl" }, META[tab].short));

      const popEl = el("div", { class: `er-pop tab-${tab}`, hidden: true });
      const railEl = el("div", { class: `er-rail ${side} tab-${tab}` }, stripBtn, popEl);
      const info = { side, railEl, stripBtn, countEl, popEl, pills: [] };

      popEl.addEventListener("pointerenter", () => {
        pointerInside = true;
        clearTimeout(hoverTimer);
        hoverTimer = null;
        promotePopover(info);
      });
      popEl.addEventListener("pointerleave", () => {
        pointerInside = false;
        if (currentView === "overview") window.SkillTreeOverview?.onPopoverLeave?.();
        else if ((currentView === "plan" || currentView === "cs2023") && !pinned) hoverEnd(currentView);
      });
      popEl.addEventListener("mousedown", () => promotePopover(info));
      popEl.addEventListener("wheel", (e) => { e.stopPropagation(); }, { passive: true });

      if (side === "left") leftWrap.append(railEl);
      else rightWrap.append(railEl);
      stripMap.set(tab, info);
    });

    leftWrap.hidden = leftWrap.children.length === 0;
    rightWrap.hidden = rightWrap.children.length === 0;
  }

  function drawLines() {
    rafId = 0;
    if (!svg) return;
    svg.replaceChildren();
    if (!enabled || !active || window.innerWidth < 960) return;

    const lRect = layoutEl.getBoundingClientRect();
    let ax, ay, anchorLeft, anchorRight;
    if (active.anchor && typeof active.anchor.getBoundingClientRect === "function") {
      if (!active.anchor.isConnected) return;
      const r = active.anchor.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.right < lRect.left || r.left > lRect.right || r.bottom < lRect.top || r.top > lRect.bottom) return;
      ax = r.left + r.width / 2 - lRect.left;
      ay = r.top + r.height / 2 - lRect.top;
      anchorLeft = Math.max(8, r.left - lRect.left);
      anchorRight = Math.min(lRect.width - 8, r.right - lRect.left);
    } else if (active.anchor && typeof active.anchor.x === "number") {
      if (active.anchor.visible === false) return;
      ax = active.anchor.x - lRect.left;
      ay = active.anchor.y - lRect.top;
      anchorLeft = typeof active.anchor.left === "number" ? Math.max(8, active.anchor.left - lRect.left) : ax;
      anchorRight = typeof active.anchor.right === "number" ? Math.min(lRect.width - 8, active.anchor.right - lRect.left) : ax;
    } else {
      return;
    }

    // Clamp anchor inside layout bounds cleanly
    ax = Math.max(8, Math.min(lRect.width - 8, ax));
    ay = Math.max(8, Math.min(lRect.height - 8, ay));

    for (const [tab, info] of stripMap) {
      if (info.popEl.hidden) continue;
      const listEl = info.popEl.querySelector(".er-pop-list");
      const listRect = listEl ? listEl.getBoundingClientRect() : info.popEl.getBoundingClientRect();
      for (const p of info.pills) {
        if (p.btn.hidden) continue;
        const pr = p.btn.getBoundingClientRect();
        if (pr.width === 0 && pr.height === 0) continue;
        if (pr.bottom < listRect.top + 2 || pr.top > listRect.bottom - 2) continue;
        const px = (info.side === "left" ? pr.right : pr.left) - lRect.left;
        const py = pr.top + pr.height / 2 - lRect.top;
        const startX = info.side === "left" ? anchorLeft : anchorRight;
        const dx = Math.max(48, Math.abs(px - startX) * 0.45);
        const c1x = info.side === "left" ? startX - dx : startX + dx;
        const c2x = info.side === "left" ? px + dx : px - dx;
        const path = document.createElementNS(SVGNS, "path");
        path.setAttribute("d", `M ${startX.toFixed(1)} ${ay.toFixed(1)} C ${c1x.toFixed(1)} ${ay.toFixed(1)}, ${c2x.toFixed(1)} ${py.toFixed(1)}, ${px.toFixed(1)} ${py.toFixed(1)}`);
        path.setAttribute("class", `er-path tab-${tab}`);
        path.dataset.key = `${tab}:${p.id}`;
        svg.append(path);
        p.pathEl = path;
      }
    }
  }

  function scheduleLines() {
    if (!active || !enabled) return;
    if (!rafId) rafId = requestAnimationFrame(drawLines);
  }

  function highlightPath(key) {
    if (!svg) return;
    for (const p of svg.children) {
      if (!key) {
        p.classList.remove("active", "dim");
      } else {
        const match = p.dataset.key === key;
        p.classList.toggle("active", match);
        p.classList.toggle("dim", !match);
      }
    }
  }

  function renderActivePops() {
    if (!active || !enabled) return;
    const cap = 5;
    for (const [tab, info] of stripMap) {
      const ids = active.conns[tab] || [];
      info.pills = [];
      info.railEl.classList.toggle("has-links", ids.length > 0);
      info.railEl.classList.toggle("dim-rail", ids.length === 0);
      info.countEl.textContent = ids.length ? String(ids.length) : "·";

      if (!ids.length) {
        info.popEl.hidden = true;
        info.popEl.replaceChildren();
        continue;
      }

      const btns = ids.map((id, idx) => {
        const title = labelFor(tab, id);
        const done = isDone(tab, id);
        const btn = el("button", {
          type: "button",
          class: `er-pill tab-${tab}${done ? " done" : ""}`,
          title: `${META[tab].label}: ${title}${done ? " (completed)" : ""}`,
          hidden: idx >= cap,
          onmouseenter: () => highlightPath(`${tab}:${id}`),
          onmouseleave: () => highlightPath(null),
          onfocus: () => highlightPath(`${tab}:${id}`),
          onblur: () => highlightPath(null),
          onclick: () => {
            const hash = hashFor(tab, id);
            clear();
            api?.navigate?.(hash);
          },
        }, done ? `✓ ${title}` : title);
        info.pills.push({ id, btn, tab, pathEl: null });
        return btn;
      });

      const closeBtn = el("button", {
        type: "button",
        class: "er-pop-close",
        "aria-label": `Close ${META[tab].label} links`,
        title: "Close",
        onclick: (e) => {
          e.stopPropagation();
          info.popEl.hidden = true;
          const anyOpen = [...stripMap.values()].some((x) => !x.popEl.hidden);
          if (!anyOpen) clear();
          else scheduleLines();
        },
      }, "×");

      const head = el("div", { class: "er-pop-head" },
        el("span", { class: "er-pop-title" }, `${META[tab].label} (${ids.length})`),
        closeBtn);

      const list = el("div", { class: "er-pop-list" }, btns);
      list.addEventListener("scroll", scheduleLines, { passive: true });
      list.addEventListener("wheel", (e) => { e.stopPropagation(); }, { passive: true });

      if (btns.length > cap) {
        let exp = false;
        const extra = btns.length - cap;
        const more = el("button", {
          type: "button",
          class: "er-more",
          onclick: () => {
            exp = !exp;
            btns.forEach((b, i) => { if (i >= cap) b.hidden = !exp; });
            more.textContent = exp ? "Show less" : `+${extra} more`;
            clampPopovers();
            scheduleLines();
          },
        }, `+${extra} more`);
        list.append(more);
      }

      info.popEl.replaceChildren(head, list);
      info.popEl.hidden = false;
    }
    layoutEl.classList.add("er-active");
    requestAnimationFrame(() => {
      clampPopovers();
      scheduleLines();
    });
  }

  function startDsmaiSync() {
    if (dsmaiLoopId) return;
    const tick = () => {
      if (!active || currentView !== "dsmai" || !enabled) {
        dsmaiLoopId = 0;
        return;
      }
      const frame = document.getElementById("dsmai-frame");
      try {
        const doc = frame?.contentDocument;
        const nodeEl = doc?.querySelector(`.node[data-id="${CSS.escape(active.id)}"]`) || doc?.querySelector(".node.focus");
        const canvasEl = doc?.querySelector(".canvas");
        if (frame && nodeEl && canvasEl) {
          const fr = frame.getBoundingClientRect();
          const nr = nodeEl.getBoundingClientRect();
          const cr = canvasEl.getBoundingClientRect();
          const visible = nr.width > 0 && nr.height > 0 && nr.right >= cr.left && nr.left <= cr.right && nr.bottom >= cr.top && nr.top <= cr.bottom;
          active.anchor = {
            left: fr.left + nr.left,
            right: fr.left + nr.right,
            x: fr.left + nr.left + nr.width / 2,
            y: fr.top + nr.top + nr.height / 2,
            visible,
          };
          drawLines();
        }
      } catch { /* ignore cross-origin */ }
      dsmaiLoopId = requestAnimationFrame(tick);
    };
    dsmaiLoopId = requestAnimationFrame(tick);
  }

  function updateAnchor(anchor) {
    if (!active) return;
    active.anchor = anchor;
    scheduleLines();
  }

  function setActiveCardClass(anchor, on) {
    if (anchor && anchor.classList) anchor.classList.toggle("er-active-card", on);
  }

  function showSelection(tab, id, anchor, isPin) {
    if (!enabled || tab !== currentView || !id) {
      clear();
      return;
    }
    const conns = getConnections(tab, id);
    const total = Object.values(conns).reduce((a, b) => a + b.length, 0);
    if (!total) {
      if (isPin) clear();
      return;
    }
    clearTimeout(hoverTimer);
    hoverTimer = null;
    if (active?.anchor) setActiveCardClass(active.anchor, false);
    pinned = isPin;
    active = { tab, id, anchor, conns };
    setActiveCardClass(anchor, true);
    renderActivePops();
    if (tab === "dsmai") startDsmaiSync();
  }

  function select(tab, id, anchor) {
    showSelection(tab, id, anchor, true);
  }

  function hoverPreview(tab, id, anchor) {
    if (pinned && active && active.tab === tab) return;
    showSelection(tab, id, anchor, false);
  }

  function hoverEnd(tab) {
    if (pinned) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      if (!pinned && !pointerInside && active?.tab === tab) clear(tab);
    }, 300);
  }

  function clear(onlyTab) {
    if (onlyTab && active && active.tab !== onlyTab) return;
    clearTimeout(hoverTimer);
    hoverTimer = null;
    if (active?.anchor) setActiveCardClass(active.anchor, false);
    active = null;
    pinned = false;
    pointerInside = false;
    if (dsmaiLoopId) { cancelAnimationFrame(dsmaiLoopId); dsmaiLoopId = 0; }
    layoutEl?.classList.remove("er-active");
    for (const info of stripMap.values()) {
      info.railEl.classList.remove("has-links", "dim-rail");
      info.railEl.style.zIndex = "";
      info.popEl.style.zIndex = "";
      info.popEl.style.top = "";
      info.popEl.style.left = "";
      info.popEl.style.right = "";
      info.popEl.style.maxHeight = "";
      info.countEl.textContent = "·";
      info.popEl.hidden = true;
      info.popEl.replaceChildren();
      info.pills = [];
    }
    if (svg) svg.replaceChildren();
  }

  function setView(v) {
    if (currentView === v && leftWrap.children.length + rightWrap.children.length > 0) return;
    currentView = v;
    clear();
    buildRails();
  }

  function syncToggleUI() {
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", String(enabled));
      toggleBtn.title = enabled ? "Hide cross-tab edge rails" : "Show cross-tab edge rails";
    }
    if (layoutEl) layoutEl.classList.toggle("er-off", !enabled);
  }

  function toggle() {
    enabled = !enabled;
    try { localStorage.setItem(STORE, enabled ? "1" : "0"); } catch { /* ignore */ }
    syncToggleUI();
    if (!enabled) clear();
    buildRails();
  }

  function init(a) {
    api = a;
    layoutEl = document.getElementById("layout");
    toggleBtn = document.getElementById("btn-edge-rails");
    if (!layoutEl) return;

    leftWrap = el("div", { class: "edge-rails-left", "aria-label": "Connected tabs on the left" });
    rightWrap = el("div", { class: "edge-rails-right", "aria-label": "Connected tabs on the right" });
    svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("class", "edge-rail-svg");
    svg.setAttribute("aria-hidden", "true");
    layoutEl.append(leftWrap, rightWrap, svg);

    syncToggleUI();
    buildRails();

    toggleBtn?.addEventListener("click", toggle);
    window.addEventListener("resize", () => { updateRailOffsets(); clampPopovers(); scheduleLines(); });
    layoutEl.addEventListener("scroll", scheduleLines, true);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && active) clear();
    });
    layoutEl.addEventListener("click", (e) => {
      if (!active) return;
      if (e.target.closest(".er-rail, .card, .region, .cs-ku, .pl-topic, #panel")) return;
      clear();
    });
  }

  return {
    init,
    setView,
    select,
    hoverPreview,
    hoverEnd,
    clear,
    updateAnchor,
    isPointerInside: () => pointerInside,
    refreshLines: scheduleLines,
    updateRailOffsets,
    toggle,
  };
})();
