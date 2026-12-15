// Unified Compute Map — ACM CS2023 Knowledge Model Checklist (offline via window.CS2023_DATA).
window.SkillTreeCS2023 = (() => {
  "use strict";

  const STORE = "cs-math-skilltree/cs2023-v1";
  const TIER_LABEL = { cs_core: "CS Core", ka_core: "KA Core", non_core: "Non-core" };
  let api = null;
  let data = null;
  let root = null;
  let built = false;

  const state = {
    checked: new Set(),
    query: "",
    tier: "all",     // all | cs_core | ka_core | non_core
    source: "all",   // all | existing | new
    status: "all",   // all | unchecked | checked
  };

  function loadFromStorage() {
    state.checked = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (saved && Array.isArray(saved.checked)) state.checked = new Set(saved.checked);
    } catch { /* ignore storage errors */ }
  }
  loadFromStorage();

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify({ version: 1, checked: [...state.checked] })); }
    catch { /* ignore */ }
  }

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

  // Precomputed DOM refs for fast filtering and live counter updates without full re-renders
  const items = []; // { id, kaCode, kuCode, coverage, tier, kind ('topic'|'ilo'), searchText, rowEl, cbEl }
  const kuNodes = []; // { ku, kaCode, el, itemIds, chips }
  const kaNodes = []; // { ka, el, progEl, kuNodes }
  let statEls = {};
  let emptyEl = null;

  function updateCounters() {
    if (!built) return;
    let csDone = 0, csTot = 0, kaDone = 0, kaTot = 0, ncDone = 0, ncTot = 0, iloDone = 0, iloTot = 0;
    for (const it of items) {
      const c = state.checked.has(it.id);
      if (it.kind === "ilo") { iloTot++; if (c) iloDone++; }
      else if (it.tier === "cs_core") { csTot++; if (c) csDone++; }
      else if (it.tier === "ka_core") { kaTot++; if (c) kaDone++; }
      else if (it.tier === "non_core") { ncTot++; if (c) ncDone++; }
    }
    let kuDone = 0;
    for (const kn of kuNodes) {
      if (kn.itemIds.length && kn.itemIds.every((id) => state.checked.has(id))) kuDone++;
    }
    for (const ka of kaNodes) {
      let d = 0, t = 0;
      for (const kn of ka.kuNodes) {
        t += kn.itemIds.length;
        for (const id of kn.itemIds) if (state.checked.has(id)) d++;
      }
      ka.progEl.textContent = `${d} / ${t}`;
    }
    statEls.kus.textContent = `${kuDone}/${kuNodes.length}`;
    statEls.cs.textContent = `${csDone}/${csTot}`;
    statEls.ka.textContent = `${kaDone}/${kaTot}`;
    statEls.nc.textContent = `${ncDone}/${ncTot}`;
    statEls.ilo.textContent = `${iloDone}/${iloTot}`;
  }

  function applyFilters() {
    if (!built) return;
    const q = state.query.trim().toLowerCase();
    let visibleKAs = 0;
    for (const ka of kaNodes) {
      const kaMatches = q && (ka.ka.code.toLowerCase().includes(q) || ka.ka.name.toLowerCase().includes(q));
      let kaVisibleKUs = 0;
      for (const kn of ka.kuNodes) {
        if (state.source !== "all" && kn.ku.coverage !== state.source) {
          kn.el.hidden = true;
          continue;
        }
        const kuHeaderMatches = q && (kaMatches || kn.headerText.includes(q));
        let kuVisibleItems = 0;
        for (const it of kn.items) {
          const tierOk = state.tier === "all" || it.tier === state.tier;
          const isChk = state.checked.has(it.id);
          const statusOk = state.status === "all" || (state.status === "checked" ? isChk : !isChk);
          const qOk = !q || kuHeaderMatches || it.searchText.includes(q);
          const show = tierOk && statusOk && qOk;
          it.rowEl.hidden = !show;
          if (show) kuVisibleItems++;
        }
        kn.el.hidden = kuVisibleItems === 0;
        if (kuVisibleItems > 0) kaVisibleKUs++;
      }
      ka.el.hidden = kaVisibleKUs === 0;
      if (kaVisibleKUs > 0) {
        visibleKAs++;
        if (q) ka.el.open = true;
      }
    }
    emptyEl.hidden = visibleKAs > 0;
  }

  function refreshSkills() {
    if (!built) return;
    for (const kn of kuNodes) {
      for (const { id, chip } of kn.chips) {
        const learned = api.isLearned(id);
        chip.classList.toggle("learned", learned);
        chip.firstChild.textContent = learned ? "✓ " : "";
      }
    }
  }

  function build() {
    if (built) return;
    built = true;
    data = window.CS2023_DATA;
    if (!data) {
      root.replaceChildren(el("p", { class: "pending", style: "padding:24px" }, "CS2023 data bundle not found (cs2023-data.js). Run node scripts/build.mjs."));
      return;
    }

    const mkSelect = (id, label, options, prop) => el("select", {
      id,
      class: "cs-sel",
      "aria-label": label,
      onchange: (e) => { state[prop] = e.target.value; applyFilters(); },
    }, options.map(([val, text]) => el("option", { value: val }, text)));

    const searchInput = el("input", {
      id: "cs2023-search",
      type: "search",
      placeholder: "Search KAs, KUs, topics, skills…",
      "aria-label": "Filter CS2023 Knowledge Units and topics",
      oninput: (e) => { state.query = e.target.value; applyFilters(); },
    });

    const statChip = (label) => {
      const val = el("strong", {}, "0/0");
      return [val, el("span", { class: "cs-stat" }, `${label} `, val)];
    };
    const [sKus, elKus] = statChip("KUs");
    const [sCs, elCs] = statChip("CS");
    const [sKa, elKa] = statChip("KA");
    const [sNc, elNc] = statChip("Non");
    const [sIlo, elIlo] = statChip("ILO");
    statEls = { kus: sKus, cs: sCs, ka: sKa, nc: sNc, ilo: sIlo };

    let allExpanded = false;
    const expandBtn = el("button", {
      class: "btn small pl-icon-btn",
      type: "button",
      title: "Expand all Knowledge Areas",
      "aria-label": "Expand all Knowledge Areas",
      onclick: () => {
        allExpanded = !allExpanded;
        kaNodes.forEach((k) => { k.el.open = allExpanded; });
        expandBtn.textContent = allExpanded ? "⊟" : "⊞";
        expandBtn.title = allExpanded ? "Collapse all Knowledge Areas" : "Expand all Knowledge Areas";
        expandBtn.setAttribute("aria-label", expandBtn.title);
      },
    }, "⊞");

    const resetBtn = el("button", {
      class: "btn small pl-icon-btn",
      type: "button",
      title: "Reset CS2023 progress",
      "aria-label": "Reset CS2023 progress",
      onclick: () => {
        if (!state.checked.size) return;
        if (!window.confirm("Reset all checked CS2023 items?")) return;
        state.checked.clear();
        for (const it of items) it.cbEl.checked = false;
        save();
        updateCounters();
        applyFilters();
      },
    }, "↺");

    const header = el("div", { class: "cs-sticky" },
      el("div", { class: "cs-row-1" },
        el("div", { class: "cs-stats", "aria-live": "polite" }, elKus, elCs, elKa, elNc, elIlo),
        searchInput,
        mkSelect("cs2023-tier", "Filter by tier", [["all", "All Tiers"], ["cs_core", "CS Core"], ["ka_core", "KA Core"], ["non_core", "Non-core"]], "tier"),
        mkSelect("cs2023-source", "Filter by source", [["all", "All Sources"], ["existing", "Existing"], ["new", "New (CS2023)"]], "source"),
        mkSelect("cs2023-status", "Filter by status", [["all", "All Status"], ["unchecked", "Unchecked"], ["checked", "Checked"]], "status"),
        expandBtn,
        resetBtn),
      el("nav", { class: "cs-jumps", "aria-label": "Jump to Knowledge Area" },
        el("a", {
          class: "cs-acm-src",
          href: "https://www.acm.org/",
          target: "_blank",
          rel: "noopener noreferrer",
          title: "Curriculum data taken from the official ACM/IEEE-CS/AAAI CS2023 website",
        }, "Source: ACM ↗"),
        data.knowledge_areas.map((ka) => el("button", {
          type: "button",
          class: "cs-jump-pill",
          onclick: () => {
            const target = kaNodes.find((k) => k.ka.code === ka.code);
            if (!target) return;
            target.el.hidden = false;
            target.el.open = true;
            target.el.scrollIntoView({ behavior: "smooth", block: "start" });
          },
        }, ka.code))));

    const listWrap = el("div", { class: "cs-list" });
    emptyEl = el("p", { class: "pending cs-empty", hidden: true }, "No CS2023 topics or learning outcomes match your current search/filter.");
    listWrap.append(emptyEl);

    for (const ka of data.knowledge_areas) {
      const progEl = el("span", { class: "cs-ka-prog" }, "0 / 0");
      const kaBody = el("div", { class: "cs-ka-body" });
      if (ka.professional_dispositions?.length) {
        kaBody.append(el("details", { class: "cs-disp" },
          el("summary", {}, `Professional Dispositions (${ka.professional_dispositions.length})`),
          el("ul", {}, ka.professional_dispositions.map((d) => el("li", {}, d)))));
      }

      const kaEl = el("details", { class: "cs-ka", id: `cs2023-ka-${ka.code}`, open: true },
        el("summary", { class: "cs-ka-head" },
          el("span", { class: "cs-ka-code" }, ka.code),
          el("span", { class: "cs-ka-name" }, ka.name),
          el("span", { class: "cs-ka-meta" }, `${ka.knowledge_units.length} KUs`),
          progEl),
        kaBody);

      const kaNode = { ka, el: kaEl, progEl, kuNodes: [] };
      kaNodes.push(kaNode);

      for (const ku of ka.knowledge_units) {
        const chips = [];
        const skillTextParts = [];
        const chipEls = (ku.skillIds || []).map((sid) => {
          const sk = api.skill(sid);
          const title = sk ? (sk.en || sk.name) : sid;
          skillTextParts.push(`${sid} ${title}`);
          const learned = api.isLearned(sid);
          const chip = el("button", {
            type: "button",
            class: `cs-skill-chip${learned ? " learned" : ""}`,
            title: `Open ${sid} in Skill Map`,
            onclick: () => api.openSkill(sid),
          }, el("span", { "aria-hidden": "true" }, learned ? "✓ " : ""), `${sid} · ${title}`);
          chips.push({ id: sid, chip });
          return chip;
        });

        const itemsBox = el("div", { class: "cs-ku-items" });
        const kuItems = [];
        const kuItemIds = [];

        const addItemRow = (itemId, kind, tier, labelText, subtopics = []) => {
          const cb = el("input", {
            type: "checkbox",
            checked: state.checked.has(itemId),
            onchange: () => {
              if (cb.checked) state.checked.add(itemId);
              else state.checked.delete(itemId);
              save();
              updateCounters();
              if (state.status !== "all") applyFilters();
            },
          });
          const badge = kind === "ilo"
            ? el("span", { class: "cs-tier ilo" }, tier ? `Outcome · ${TIER_LABEL[tier]}` : "Outcome")
            : el("span", { class: `cs-tier ${tier}` }, TIER_LABEL[tier]);
          const subEl = subtopics.length
            ? el("ul", { class: "cs-subtopics" }, subtopics.map((st) => el("li", {}, st.text)))
            : null;
          const rowEl = el("label", { class: "cs-item" },
            cb,
            el("span", { class: "cs-item-main" }, badge, el("span", { class: "cs-item-text" }, labelText), subEl));
          const searchText = [labelText, ...subtopics.map((st) => st.text)].join(" ").toLowerCase();
          const obj = { id: itemId, kaCode: ka.code, kuCode: ku.code, coverage: ku.coverage, tier, kind, searchText, rowEl, cbEl: cb };
          items.push(obj);
          kuItems.push(obj);
          kuItemIds.push(itemId);
          itemsBox.append(rowEl);
        };

        for (const tier of ["cs_core", "ka_core", "non_core"]) {
          (ku[tier] || []).forEach((t, idx) => {
            addItemRow(`t:${ku.code}:${tier}:${idx}`, "topic", tier, t.topic, t.subtopics || []);
          });
        }
        (ku.illustrative_learning_outcomes || []).forEach((ilo, idx) => {
          addItemRow(`o:${ku.code}:${idx}`, "ilo", ilo.tier || null, ilo.outcome);
        });

        const kuXl = window.CROSSLINKS_DATA?.byCs2023?.[ku.code];
        const kuXlEl = kuXl ? window.SkillTreeCrosslinks?.renderChips({
          groups: [
            { tab: "plan", label: "2-Yr Plan", ids: kuXl.plan2yr },
            { tab: "dsmai", label: "DSMAI", ids: kuXl.dsmai },
          ],
          navigate: (h) => api?.navigate?.(h),
          isSkillLearned: (sid) => api?.isLearned?.(sid),
        }) : null;

        const hasXl = !!window.CROSSLINKS_DATA?.byCs2023?.[ku.code];
        const kuEl = el("article", {
          class: `cs-ku${hasXl ? " has-xlinks" : ""}`,
          onpointerenter: hasXl ? () => window.SkillTreeEdgeRails?.hoverPreview?.("cs2023", ku.code, kuEl) : null,
          onpointerleave: hasXl ? () => window.SkillTreeEdgeRails?.hoverEnd?.("cs2023") : null,
          onclick: (e) => {
            if (e.target.closest("button, a, input")) return;
            api?.onSelectItem?.("cs2023", ku.code, kuEl);
          },
        },
          el("header", { class: "cs-ku-head" },
            el("div", { class: "cs-ku-title-row" },
              el("h3", {}, `${ku.code}${ku.title ? `: ${ku.title}` : ""}`),
              el("span", { class: `cs-cov-badge ${ku.coverage}` }, ku.coverage === "new" ? "New (CS2023)" : "Existing")),
            el("div", { class: "cs-chips" }, chipEls),
            kuXlEl),
          itemsBox);

        const headerText = `${ku.code} ${ku.title} ${skillTextParts.join(" ")}`.toLowerCase();
        const kn = { ku, kaCode: ka.code, el: kuEl, headerText, items: kuItems, itemIds: kuItemIds, chips };
        kuNodes.push(kn);
        kaNode.kuNodes.push(kn);
        kaBody.append(kuEl);
      }

      listWrap.append(kaEl);
    }

    root.replaceChildren(header, listWrap);
    updateCounters();
    applyFilters();
  }

  function flashEl(elTarget) {
    if (!elTarget) return;
    elTarget.classList.remove("flash-highlight");
    requestAnimationFrame(() => {
      elTarget.classList.add("flash-highlight");
      setTimeout(() => elTarget.classList.remove("flash-highlight"), 2000);
    });
  }

  function focusItem(id) {
    if (!built) build();
    const kaTarget = kaNodes.find((k) => k.ka.code === id);
    const kuTarget = kuNodes.find((k) => k.ku.code === id);
    const node = kaTarget?.el || kuTarget?.el;
    if (!node) return;
    if (node.hidden) {
      state.query = "";
      state.tier = "all";
      state.source = "all";
      state.status = "all";
      const s = document.getElementById("cs2023-search");
      if (s) s.value = "";
      for (const sid of ["cs2023-tier", "cs2023-source", "cs2023-status"]) {
        const sel = document.getElementById(sid);
        if (sel) sel.value = "all";
      }
      applyFilters();
    }
    if (kuTarget) {
      const parentKa = kaNodes.find((k) => k.ka.code === kuTarget.kaCode);
      if (parentKa) parentKa.el.open = true;
      kuTarget.el.open = true;
    } else if (kaTarget) {
      kaTarget.el.open = true;
    }
    node.scrollIntoView({ block: "center", behavior: "smooth" });
    flashEl(node);
  }

  function getSummary() {
    const d = data || window.CS2023_DATA;
    let kuDone = 0;
    let kuTotal = 0;
    let itemDone = 0;
    let itemTotal = 0;
    if (!d?.knowledge_areas) return { kuDone, kuTotal, itemDone, itemTotal };
    for (const ka of d.knowledge_areas) {
      for (const ku of ka.knowledge_units || []) {
        kuTotal++;
        const ids = [];
        for (const tier of ["cs_core", "ka_core", "non_core"]) {
          (ku[tier] || []).forEach((_, idx) => ids.push(`t:${ku.code}:${tier}:${idx}`));
        }
        (ku.illustrative_learning_outcomes || []).forEach((_, idx) => ids.push(`o:${ku.code}:${idx}`));
        itemTotal += ids.length;
        let doneInKu = 0;
        for (const id of ids) if (state.checked.has(id)) { doneInKu++; itemDone++; }
        if (ids.length && doneInKu === ids.length) kuDone++;
      }
    }
    return { kuDone, kuTotal, itemDone, itemTotal };
  }

  function reloadFromStorage() {
    loadFromStorage();
    if (!built) return;
    for (const it of items) it.cbEl.checked = state.checked.has(it.id);
    updateCounters();
    applyFilters();
  }

  function reset() {
    state.checked.clear();
    save();
    if (!built) return;
    for (const it of items) it.cbEl.checked = false;
    updateCounters();
    applyFilters();
  }

  return {
    init(a) {
      api = a;
      root = document.getElementById("cs2023-view");
    },
    show() {
      if (!built) build();
      else refreshSkills();
    },
    refreshSkills,
    focusItem,
    getSummary,
    reloadFromStorage,
    reset,
  };
})();
