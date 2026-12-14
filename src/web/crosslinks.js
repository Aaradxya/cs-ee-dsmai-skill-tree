// CS × CE × EE Skill Tree — shared cross-tab chip renderer (Skill Map, CS2023, 2-Yr Plan, DSMAI).
window.SkillTreeCrosslinks = (() => {
  "use strict";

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

  function isDone(tab, id, isSkillLearned) {
    if (tab === "map") return !!isSkillLearned?.(id);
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

  function renderChips({ groups, navigate, isSkillLearned, cap = 5 }) {
    const D = window.CROSSLINKS_DATA;
    if (!D) return null;
    const rows = [];
    for (const g of groups) {
      if (!g.ids?.length) continue;
      const labels = D.labels?.[g.tab === "map" ? "skill" : g.tab === "plan" ? "plan2yr" : g.tab] || {};
      const allBtns = g.ids.map((id, idx) => {
        const title = labels[id] || id;
        const done = isDone(g.tab, id, isSkillLearned);
        const hash = g.tab === "map" ? `#skill/${id}`
          : g.tab === "cs2023" ? `#cs2023/${encodeURIComponent(id)}`
          : g.tab === "plan" ? `#plan/${encodeURIComponent(id)}`
          : `#dsmai/${encodeURIComponent(id)}`;
        const text = g.tab === "map" ? `${id} · ${title}` : g.tab === "cs2023" ? `${id} · ${title}` : title;
        const btn = el("button", {
          type: "button",
          class: `xlink-chip tab-${g.tab}${done ? " done" : ""}`,
          title: `${g.label}: ${text}${done ? " (completed)" : ""}`,
          hidden: idx >= cap,
          onclick: () => navigate(hash),
        }, done ? `✓ ${text}` : text);
        return btn;
      });

      const listEl = el("div", { class: "xlink-list" }, allBtns);
      if (allBtns.length > cap) {
        let expanded = false;
        const extra = allBtns.length - cap;
        const moreBtn = el("button", {
          type: "button",
          class: "xlink-more",
          onclick: () => {
            expanded = !expanded;
            allBtns.forEach((b, i) => { if (i >= cap) b.hidden = !expanded; });
            moreBtn.textContent = expanded ? "Show less" : `+${extra} more`;
          },
        }, `+${extra} more`);
        listEl.append(moreBtn);
      }

      rows.push(el("div", { class: "xlink-row" },
        el("span", { class: "xlink-lbl" }, `${g.label}:`),
        listEl));
    }
    if (!rows.length) return null;
    return el("div", { class: "xlink-wrap" }, rows);
  }

  return { renderChips };
})();
