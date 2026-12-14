// CS × CE × EE Skill Tree — offline Global Search across all 5 tabs:
// Overview (15 domains), Skill Map (232 skills + outlines), DSMAI (301 AI concepts),
// CS2023 (17 KAs + 166 KUs + topics + outcomes), and 2-Yr Plan (9 phases + 36 topics).
window.SkillTreeGlobalSearch = (() => {
  "use strict";

  const TABS = [
    { id: "all", label: "All" },
    { id: "overview", label: "Overview" },
    { id: "map", label: "Skill Map" },
    { id: "dsmai", label: "DSMAI" },
    { id: "cs2023", label: "CS2023" },
    { id: "plan", label: "2-Yr Plan" },
  ];

  const BADGE = {
    overview: "Overview",
    map: "Skill Map",
    dsmai: "DSMAI",
    cs2023: "CS2023",
    plan: "2-Yr Plan",
  };

  let api = null;
  let items = [];
  let outlinesLoaded = false;
  let outlinesLoading = false;
  let activeTab = "all";
  let hits = [];
  let hitIdx = 0;

  let dialog = null;
  let input = null;
  let tabsEl = null;
  let resultsEl = null;
  let btnSearch = null;

  function loadOutlinesLazy() {
    if (window.SKILLTREE_OUTLINES) {
      if (!outlinesLoaded) {
        outlinesLoaded = true;
        buildIndex();
        if (dialog?.open && input?.value.trim()) render();
      }
      return;
    }
    if (outlinesLoading) return;
    outlinesLoading = true;
    const s = document.createElement("script");
    s.src = "outlines.js";
    s.onload = () => {
      outlinesLoaded = true;
      buildIndex();
      if (dialog?.open && input?.value.trim()) render();
    };
    s.onerror = () => { outlinesLoading = false; };
    document.head.append(s);
  }

  function extractOutlineText(outline) {
    if (!outline) return "";
    const parts = [];
    const walk = (nodes) => {
      if (!Array.isArray(nodes)) return;
      for (const n of nodes) {
        if (n.title) parts.push(n.title);
        if (n.en) parts.push(n.en);
        if (n.children) walk(n.children);
      }
    };
    walk(outline.nodes);
    if (Array.isArray(outline.coverage)) {
      for (const c of outline.coverage) {
        if (c.topic) parts.push(c.topic);
      }
    }
    return parts.join(" ");
  }

  function readSet(key, field) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      return new Set(Array.isArray(raw[field]) ? raw[field] : []);
    } catch {
      return new Set();
    }
  }

  function buildIndex() {
    const next = [];
    const D = window.SKILLTREE;
    const outlines = window.SKILLTREE_OUTLINES || {};

    // 1. Overview (15 domains)
    if (D?.lanes) {
      const skillsByLane = new Map();
      for (const s of D.skills || []) {
        if (!skillsByLane.has(s.lane)) skillsByLane.set(s.lane, []);
        skillsByLane.get(s.lane).push(s.en || s.name);
      }
      for (const l of D.lanes) {
        const title = l.en || l.name;
        const sub = l.desc || `Domain ${l.id} · ${(skillsByLane.get(l.id) || []).length} skills`;
        const extra = [l.id, l.name, l.short, ...(skillsByLane.get(l.id) || [])].join(" ");
        next.push({
          tab: "overview",
          id: l.id,
          title: `${l.id} · ${title}`,
          rawTitle: title,
          sub,
          hash: `#overview/${l.id}`,
          search: `${l.id} ${title} ${extra}`.toLowerCase(),
          done: () => false,
        });
      }
    }

    // 2. Skill Map (232 skills + outlines)
    if (D?.skills) {
      const stdMap = { CS2023: "CS Core", CE2016: "CE Core", "国标": "EE Core" };
      for (const s of D.skills) {
        const title = s.en || s.name;
        const tags = (s.standards || []).map((t) => stdMap[t] || t).join(" ");
        const outlineTxt = extractOutlineText(outlines[s.id]);
        next.push({
          tab: "map",
          id: s.id,
          title: `${s.id} · ${title}`,
          rawTitle: title,
          sub: s.desc || "",
          hash: `#skill/${s.id}`,
          search: `${s.id} ${title} ${s.name || ""} ${s.desc || ""} ${tags} ${s.scope || ""} ${outlineTxt}`.toLowerCase(),
          done: () => api?.isSkillLearned?.(s.id) || false,
        });
      }
    }

    // 3. DSMAI (301 AI concepts)
    const dsmai = window.DSMAI;
    if (dsmai?.nodes) {
      const layerNames = new Map((dsmai.layers || []).map((l) => [l.id, l.name]));
      for (const n of dsmai.nodes) {
        const layerName = layerNames.get(n.layer) || n.layer;
        const meta = [layerName, n.group, n.year].filter(Boolean).join(" · ");
        next.push({
          tab: "dsmai",
          id: n.id,
          title: n.label,
          rawTitle: n.label,
          sub: `${meta}${n.text ? " — " + n.text : ""}`,
          hash: `#dsmai/${encodeURIComponent(n.id)}`,
          search: `${n.id} ${n.label} ${layerName} ${n.group || ""} ${n.aka || ""} ${n.text || ""} ${n.year || ""}`.toLowerCase(),
          done: () => false,
        });
      }
    }

    // 4. CS2023 (17 KAs + 166 KUs + topics + outcomes)
    const cs = window.CS2023_DATA;
    if (cs?.knowledge_areas) {
      for (const ka of cs.knowledge_areas) {
        const disp = (ka.dispositions || []).map((d) => `${d.name} ${d.description}`).join(" ");
        next.push({
          tab: "cs2023",
          id: ka.code,
          title: `${ka.code} · ${ka.name}`,
          rawTitle: ka.name,
          sub: `${ka.knowledge_units.length} Knowledge Units`,
          hash: `#cs2023/${encodeURIComponent(ka.code)}`,
          search: `${ka.code} ${ka.name} ${disp}`.toLowerCase(),
          done: () => false,
        });
        for (const ku of ka.knowledge_units) {
          const itemIds = [];
          const textParts = [];
          for (const tier of ["cs_core", "ka_core", "non_core"]) {
            (ku[tier] || []).forEach((t, idx) => {
              itemIds.push(`t:${ku.code}:${tier}:${idx}`);
              if (t.topic) textParts.push(t.topic);
              for (const st of t.subtopics || []) if (st.text) textParts.push(st.text);
            });
          }
          (ku.illustrative_learning_outcomes || []).forEach((ilo, idx) => {
            itemIds.push(`o:${ku.code}:${idx}`);
            if (ilo.outcome) textParts.push(ilo.outcome);
          });
          next.push({
            tab: "cs2023",
            id: ku.code,
            title: `${ku.code} · ${ku.title}`,
            rawTitle: ku.title,
            sub: `${ka.code} (${ka.name}) · ${(ku.skillIds || []).join(", ")}`,
            hash: `#cs2023/${encodeURIComponent(ku.code)}`,
            search: `${ku.code} ${ku.title} ${ka.code} ${ka.name} ${textParts.join(" ")} ${(ku.skillIds || []).join(" ")}`.toLowerCase(),
            done: () => {
              if (!itemIds.length) return false;
              const set = readSet("cs-math-skilltree/cs2023-v1", "checked");
              return itemIds.every((id) => set.has(id));
            },
          });
        }
      }
    }

    // 5. 2-Yr Plan (9 phases + 36 topics)
    const plan = window.CURRICULUM_2YR_DATA;
    if (plan?.phases) {
      for (const p of plan.phases) {
        next.push({
          tab: "plan",
          id: p.id,
          title: `${p.id} · ${p.title}`,
          rawTitle: p.title,
          sub: `Weeks ${p.weeks} · ${p.totalHrs}h · ${p.topics.length} topics`,
          hash: `#plan/${encodeURIComponent(p.id)}`,
          search: `${p.id} ${p.title} weeks ${p.weeks} ${p.intro || ""} ${p.summary || ""}`.toLowerCase(),
          done: () => {
            const set = readSet("cs-math-skilltree/plan-2yr-v1", "checked");
            return p.topics.length > 0 && p.topics.every((t) => ["base", "med", "hard"].every((k) => set.has(`${t.id}:${k}`)));
          },
        });
        for (const t of p.topics) {
          next.push({
            tab: "plan",
            id: t.id,
            title: `Wk ${t.week} · ${t.title}`,
            rawTitle: t.title,
            sub: `${p.id} · ${t.totalHrs}h · ${(t.institutions || []).join(", ")}`,
            hash: `#plan/${encodeURIComponent(t.id)}`,
            search: `${t.id} ${p.id} ${p.title} week ${t.week} wk ${t.week} ${t.title} ${t.base} ${t.med} ${t.hard} ${(t.institutions || []).join(" ")} ${(t.unlocks || []).join(" ")} ${(t.skillIds || []).join(" ")}`.toLowerCase(),
            done: () => {
              const set = readSet("cs-math-skilltree/plan-2yr-v1", "checked");
              return ["base", "med", "hard"].every((k) => set.has(`${t.id}:${k}`));
            },
          });
        }
      }
    }

    items = next;
  }

  function scoreItem(it, q, terms) {
    const rt = it.rawTitle.toLowerCase();
    const tt = it.title.toLowerCase();
    if (rt === q || it.id.toLowerCase() === q) return 100 + (it.tab === "map" ? 5 : 0);
    if (rt.startsWith(q)) return 80 + (it.tab === "map" ? 5 : 0);
    if (tt.includes(q)) return 60 + (it.tab === "map" ? 5 : 0);
    if (terms.length > 1 && terms.every((w) => rt.includes(w))) return 50;
    if (it.search.includes(q)) return 30;
    return 10;
  }

  function render() {
    const q = (input.value || "").trim().toLowerCase();
    const counts = { all: 0, overview: 0, map: 0, dsmai: 0, cs2023: 0, plan: 0 };
    let matched = [];

    if (q) {
      const terms = q.split(/\s+/).filter(Boolean);
      matched = items
        .filter((it) => terms.every((w) => it.search.includes(w)))
        .map((it) => ({ it, score: scoreItem(it, q, terms) }))
        .sort((a, b) => b.score - a.score || a.it.title.localeCompare(b.it.title))
        .map((x) => x.it);
      for (const it of matched) {
        counts.all++;
        counts[it.tab]++;
      }
    }

    // Update filter chip counts
    for (const btn of tabsEl.querySelectorAll("button[data-tab]")) {
      const tid = btn.dataset.tab;
      const base = TABS.find((t) => t.id === tid)?.label || tid;
      btn.textContent = q ? `${base} (${counts[tid] || 0})` : base;
      btn.setAttribute("aria-pressed", String(activeTab === tid));
    }

    if (!q) {
      hits = [];
      resultsEl.replaceChildren(
        makeEl("li", { class: "gsearch-hint-row", role: "option", "aria-disabled": "true" },
          "Type to search across Overview domains, 232 Skills, 301 DSMAI AI concepts, 166 CS2023 Knowledge Units, and 36 2-Yr Plan topics.")
      );
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      return;
    }

    const filtered = activeTab === "all" ? matched : matched.filter((it) => it.tab === activeTab);
    hits = filtered.slice(0, 60);
    hitIdx = 0;

    if (!hits.length) {
      resultsEl.replaceChildren(
        makeEl("li", { class: "gsearch-hint-row", role: "option", "aria-disabled": "true" }, "No matches found")
      );
      input.setAttribute("aria-expanded", "true");
      input.removeAttribute("aria-activedescendant");
      return;
    }

    resultsEl.replaceChildren(...hits.map((it, i) => {
      const isDone = it.done();
      const subText = it.sub.length > 130 ? it.sub.slice(0, 127) + "…" : it.sub;
      return makeEl("li", {
        role: "option",
        id: `sr-${i}`,
        class: "gsearch-item",
        "aria-selected": String(i === hitIdx),
        onmousedown: (e) => { e.preventDefault(); pick(it); },
      },
        makeEl("span", { class: `gsearch-badge tab-${it.tab}` }, BADGE[it.tab]),
        makeEl("div", { class: "gsearch-main" },
          makeEl("div", { class: "gsearch-title" }, it.title),
          subText ? makeEl("div", { class: "gsearch-sub" }, subText) : null),
        isDone ? makeEl("span", { class: "gsearch-done", title: "Completed" }, "✓") : null);
    }));

    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-activedescendant", "sr-0");
  }

  function makeEl(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
    return n;
  }

  function pick(it) {
    if (!it) return;
    close();
    api?.navigate?.(it.hash);
  }

  function open() {
    if (!dialog) return;
    loadOutlinesLazy();
    if (!dialog.open) dialog.showModal();
    btnSearch?.setAttribute("aria-expanded", "true");
    render();
    input.focus();
    input.select();
  }

  function close() {
    if (dialog?.open) dialog.close();
    btnSearch?.setAttribute("aria-expanded", "false");
  }

  function init(a) {
    api = a;
    dialog = document.getElementById("global-search-dialog");
    input = document.getElementById("search-input");
    tabsEl = document.getElementById("gsearch-tabs");
    resultsEl = document.getElementById("search-results");
    btnSearch = document.getElementById("btn-search");

    buildIndex();

    if (tabsEl) {
      tabsEl.replaceChildren(...TABS.map((t) => makeEl("button", {
        type: "button",
        class: "gsearch-chip",
        "data-tab": t.id,
        "aria-pressed": String(activeTab === t.id),
        onclick: () => { activeTab = t.id; render(); input.focus(); },
      }, t.label)));
    }

    btnSearch?.addEventListener("click", () => {
      if (dialog?.open) close();
      else open();
    });

    document.getElementById("gsearch-close")?.addEventListener("click", close);

    dialog?.addEventListener("click", (e) => {
      if (e.target === dialog) close();
    });
    dialog?.addEventListener("close", () => {
      btnSearch?.setAttribute("aria-expanded", "false");
    });

    input?.addEventListener("input", render);
    input?.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!hits.length) return;
        e.preventDefault();
        hitIdx = (hitIdx + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
        [...resultsEl.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === hitIdx)));
        const activeLi = document.getElementById(`sr-${hitIdx}`);
        activeLi?.scrollIntoView({ block: "nearest" });
        input.setAttribute("aria-activedescendant", `sr-${hitIdx}`);
      } else if (e.key === "Enter" && hits[hitIdx]) {
        e.preventDefault();
        pick(hits[hitIdx]);
      }
    });
  }

  return { init, open, close };
})();
