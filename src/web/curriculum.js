// Unified Compute Map — 2-Year Consolidated Curriculum Plan (offline via window.CURRICULUM_2YR_DATA).
window.SkillTreeCurriculum = (() => {
  "use strict";

  const STORE = "cs-math-skilltree/plan-2yr-v1";
  let api = null;
  let data = null;
  let root = null;
  let built = false;

  const state = {
    checked: new Set(), // e.g. "P1.1:base", "P1.1:med", "P1.1:hard"
    query: "",
    status: "all", // all | not_started | in_progress | completed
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

  const tierKey = (tid, tier) => `${tid}:${tier}`;
  const TIERS = [
    ["base", "BASE", "baseHrs"],
    ["med", "MED", "medHrs"],
    ["hard", "HARD", "hardHrs"],
  ];

  const topicNodes = []; // { topic, phaseId, el, quickCb, tierCbs, statusEl, hrsEl, searchText, chips }
  const phaseNodes = []; // { phase, el, progTextEl, barFillEl, jumpBtn, topicNodes }
  let dash = {};
  let summaryBox = null;
  let emptyEl = null;

  function topicStatus(t) {
    const cnt = TIERS.filter(([k]) => state.checked.has(tierKey(t.id, k))).length;
    if (cnt === 0) return "not_started";
    if (cnt === 3) return "completed";
    return "in_progress";
  }

  function topicDoneHrs(t) {
    return TIERS.reduce((sum, [k, , hKey]) => sum + (state.checked.has(tierKey(t.id, k)) ? t[hKey] : 0), 0);
  }

  function updateProgress() {
    if (!built) return;
    let totalDoneHrs = 0;
    const totalPlanHrs = data.budget.totalPlanHrs;
    let phasesDone = 0;
    let topicsDone = 0;
    let upNext = null;

    for (const pn of phaseNodes) {
      let pDoneHrs = 0;
      let pTopicsDone = 0;
      for (const tn of pn.topicNodes) {
        const t = tn.topic;
        const st = topicStatus(t);
        const doneH = topicDoneHrs(t);
        pDoneHrs += doneH;
        totalDoneHrs += doneH;

        const allDone = st === "completed";
        if (allDone) pTopicsDone++;
        else if (!upNext) upNext = tn;

        tn.quickCb.checked = allDone;
        tn.quickCb.indeterminate = st === "in_progress";
        tn.hrsEl.textContent = `${doneH}/${t.totalHrs}h · ${t.hrsPerDay}/day`;
        tn.statusEl.className = `pl-status ${st}`;
        tn.statusEl.textContent = st === "completed" ? "Completed" : st === "in_progress" ? "In Progress" : "Not Started";
        tn.el.classList.toggle("done", allDone);
      }
      if (pTopicsDone === pn.topicNodes.length) phasesDone++;
      topicsDone += pTopicsDone;
      const pctP = pn.phase.totalHrs ? (100 * pDoneHrs) / pn.phase.totalHrs : 0;
      pn.barFillEl.style.width = `${pctP}%`;
      pn.progTextEl.textContent = `${pDoneHrs}/${pn.phase.totalHrs}h · ${pTopicsDone}/${pn.topicNodes.length} topics`;
      pn.jumpBtn.classList.toggle("done", pTopicsDone === pn.topicNodes.length);
      pn.jumpBtn.textContent = pTopicsDone === pn.topicNodes.length ? `✓ ${pn.phase.id}` : pn.phase.id;
    }

    const pct = totalPlanHrs ? Math.round((100 * totalDoneHrs) / totalPlanHrs) : 0;
    const remHrs = Math.max(0, totalPlanHrs - totalDoneHrs);
    dash.barFill.style.width = `${totalPlanHrs ? (100 * totalDoneHrs) / totalPlanHrs : 0}%`;
    dash.summaryText.textContent = `${pct}% · ${totalDoneHrs.toLocaleString()}/${totalPlanHrs.toLocaleString()}h · ${phasesDone}/${phaseNodes.length}P · ${topicsDone}/${topicNodes.length}T`;
    dash.progPill.title = `${remHrs.toLocaleString()}h left · Budget: ${(data.budget.totalBudgetHrs || 3600).toLocaleString()}h · Surplus: ~${data.budget.surplusHrs.toLocaleString()}h`;

    if (upNext) {
      dash.nextBtn.disabled = false;
      dash.nextBtn.textContent = `Next: Wk ${upNext.topic.week}`;
      dash.nextBtn.title = `Jump to Wk ${upNext.topic.week}: ${upNext.topic.title}`;
      dash.nextBtn._target = upNext;
    } else {
      dash.nextBtn.disabled = true;
      dash.nextBtn.textContent = "All done";
      dash.nextBtn.title = "All 36 topics completed!";
      dash.nextBtn._target = null;
    }
  }

  function applyFilters() {
    if (!built) return;
    const q = state.query.trim().toLowerCase();
    let visiblePhases = 0;
    for (const pn of phaseNodes) {
      let visTopics = 0;
      for (const tn of pn.topicNodes) {
        const st = topicStatus(tn.topic);
        const stOk = state.status === "all" || st === state.status;
        const qOk = !q || tn.searchText.includes(q);
        const show = stOk && qOk;
        tn.el.hidden = !show;
        if (show) visTopics++;
      }
      pn.el.hidden = visTopics === 0;
      if (visTopics > 0) {
        visiblePhases++;
        if (q) pn.el.open = true;
      }
    }
    emptyEl.hidden = visiblePhases > 0;
  }

  function refreshSkills() {
    if (!built) return;
    for (const tn of topicNodes) {
      for (const { id, chip } of tn.chips) {
        const learned = api.isLearned(id);
        chip.classList.toggle("learned", learned);
        chip.firstChild.textContent = learned ? "✓ " : "";
      }
    }
  }

  function scrollToTopic(tn) {
    if (!tn) return;
    const pn = phaseNodes.find((p) => p.phase.id === tn.phaseId);
    if (pn) { pn.el.hidden = false; pn.el.open = true; }
    tn.el.hidden = false;
    tn.el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function buildSummary() {
    const b = data.budget;
    return el("section", { class: "pl-summary-box", id: "plan-summary-box", hidden: true },
      el("div", { class: "pl-sum-grid" },
        el("div", { class: "pl-sum-card" },
          el("h3", {}, "How This Works & 3,600h Budget"),
          el("ul", { class: "pl-bullets" }, data.howThisWorks.map((x) => el("li", {}, x))),
          el("p", { class: "pl-budget-note" }, b.totalsText),
          el("p", { class: "pl-budget-note" }, b.budgetText),
          el("p", { class: "pl-budget-note" }, b.surplusText),
          data.portalNote ? el("p", { class: "pl-portal-note" }, data.portalNote) : null),
        el("div", { class: "pl-sum-card" },
          el("h3", {}, "Sequence Logic"),
          el("ul", { class: "pl-bullets" }, data.sequenceLogic.map((x) => el("li", {}, x))))),
      el("div", { class: "pl-sum-table-wrap" },
        el("table", { class: "pl-sum-table" },
          el("thead", {}, el("tr", {},
            ["Phase", "Name", "Weeks", "Duration", "Hours", "Avg/day", "Topics"].map((h) => el("th", { scope: "col" }, h)))),
          el("tbody", {}, data.masterSummary.map((r) => el("tr", {},
            el("td", {}, r.phase), el("td", {}, r.name), el("td", {}, r.weeks),
            el("td", {}, r.duration), el("td", {}, r.hours), el("td", {}, r.avgPerDay), el("td", {}, r.topics)))))));
  }

  function build() {
    if (built) return;
    built = true;
    data = window.CURRICULUM_2YR_DATA;
    if (!data) {
      root.replaceChildren(el("p", { class: "pending", style: "padding:24px" }, "2-Year Curriculum data bundle not found (curriculum-data.js). Run node scripts/build.mjs."));
      return;
    }

    const barFill = el("div", { class: "bar-fill" });
    const summaryText = el("span", { class: "pl-prog-txt" }, `0% · 0/${data.budget.totalPlanHrs.toLocaleString()}h · 0/${data.phases.length}P · 0/36T`);
    const progPill = el("div", {
      class: "pl-prog-pill",
      "aria-live": "polite",
      title: `${data.budget.totalPlanHrs.toLocaleString()}h left · Budget: ${(data.budget.totalBudgetHrs || 3600).toLocaleString()}h · Surplus: ~${data.budget.surplusHrs.toLocaleString()}h`,
    },
      el("div", { class: "pl-mini-prog" }, barFill),
      summaryText);

    const nextBtn = el("button", {
      type: "button",
      class: "pl-next-btn",
      onclick: () => scrollToTopic(nextBtn._target),
    }, "Next: Wk 1–2");
    dash = { barFill, summaryText, progPill, nextBtn };

    const searchInput = el("input", {
      id: "plan-search",
      type: "search",
      placeholder: "Search topic, inst, exam…",
      "aria-label": "Filter 2-year curriculum topics",
      oninput: (e) => { state.query = e.target.value; applyFilters(); },
    });

    const statusSelect = el("select", {
      id: "plan-status",
      "aria-label": "Filter topics by status",
      onchange: (e) => { state.status = e.target.value; applyFilters(); },
    },
      el("option", { value: "all" }, "All"),
      el("option", { value: "not_started" }, "Not Started"),
      el("option", { value: "in_progress" }, "In Progress"),
      el("option", { value: "completed" }, "Completed"));

    summaryBox = buildSummary();
    const summaryBtn = el("button", {
      type: "button",
      class: "btn small pl-ctl-btn",
      "aria-expanded": "false",
      "aria-controls": "plan-summary-box",
      onclick: () => {
        summaryBox.hidden = !summaryBox.hidden;
        summaryBtn.setAttribute("aria-expanded", String(!summaryBox.hidden));
      },
    }, "Summary");

    let allExpanded = false;
    const expandBtn = el("button", {
      type: "button",
      class: "btn small pl-icon-btn",
      title: "Expand all phases",
      "aria-label": "Expand all phases",
      onclick: () => {
        allExpanded = !allExpanded;
        phaseNodes.forEach((p) => { p.el.open = allExpanded; });
        expandBtn.textContent = allExpanded ? "⊟" : "⊞";
        expandBtn.title = allExpanded ? "Collapse all phases" : "Expand all phases";
        expandBtn.setAttribute("aria-label", expandBtn.title);
      },
    }, "⊞");

    const resetBtn = el("button", {
      type: "button",
      class: "btn small pl-icon-btn",
      title: "Reset progress",
      "aria-label": "Reset progress",
      onclick: () => {
        if (!state.checked.size) return;
        if (!window.confirm("Reset all checked 2-Yr Plan progress?")) return;
        state.checked.clear();
        for (const tn of topicNodes) tn.tierCbs.forEach((c) => { c.checked = false; });
        save();
        updateProgress();
        applyFilters();
      },
    }, "↺");

    const jumpNav = el("nav", { class: "pl-jumps", "aria-label": "Jump to Phase" });

    const header = el("div", { class: "pl-sticky" },
      progPill,
      jumpNav,
      searchInput,
      statusSelect,
      nextBtn,
      summaryBtn,
      expandBtn,
      resetBtn);

    const listWrap = el("div", { class: "pl-list" });
    listWrap.append(summaryBox);
    emptyEl = el("p", { class: "pending cs-empty", hidden: true }, "No curriculum topics match your current search/filter.");
    listWrap.append(emptyEl);

    for (const phase of data.phases) {
      const pBarFill = el("div", { class: "bar-fill" });
      const pProgText = el("span", { class: "cs-ka-prog" }, `0/${phase.totalHrs}h`);
      const pBody = el("div", { class: "pl-phase-body" });
      if (phase.intro) pBody.append(el("p", { class: "pl-phase-intro" }, phase.intro));

      const pEl = el("details", { class: "cs-ka pl-phase", id: `plan-phase-${phase.id}`, open: true },
        el("summary", { class: "cs-ka-head pl-phase-head" },
          el("span", { class: "cs-ka-code" }, phase.id),
          el("span", { class: "cs-ka-name" }, phase.title),
          el("span", { class: "pl-wk-pill" }, phase.weeks),
          phase.unlockNote ? el("span", { class: "pl-unlock-pill" }, phase.unlockNote) : null,
          el("div", { class: "pl-phase-prog" },
            el("div", { class: "bar pl-mini-bar" }, pBarFill),
            pProgText)),
        pBody);

      const jumpBtn = el("button", {
        type: "button",
        class: "cs-jump-pill",
        onclick: () => { pEl.hidden = false; pEl.open = true; pEl.scrollIntoView({ behavior: "smooth", block: "start" }); },
      }, phase.id);
      jumpNav.append(jumpBtn);

      const pn = { phase, el: pEl, progTextEl: pProgText, barFillEl: pBarFill, jumpBtn, topicNodes: [] };
      phaseNodes.push(pn);

      for (const t of phase.topics) {
        const hrsPill = el("span", { class: "pl-hrs-pill" }, `0/${t.totalHrs}h · ${t.hrsPerDay}/day`);
        const statusEl = el("span", { class: "pl-status not_started" }, "Not Started");
        const tierCbs = [];

        const quickCb = el("input", {
          type: "checkbox",
          "aria-label": `Mark all tiers of ${t.title} complete`,
          title: "Mark all 3 tiers (BASE, MED, HARD) complete",
          onchange: () => {
            for (const [k] of TIERS) {
              if (quickCb.checked) state.checked.add(tierKey(t.id, k));
              else state.checked.delete(tierKey(t.id, k));
            }
            tierCbs.forEach((c) => { c.checked = quickCb.checked; });
            save();
            updateProgress();
            if (state.status !== "all") applyFilters();
          },
        });

        const tierRows = TIERS.map(([k, lbl, hKey]) => {
          const id = tierKey(t.id, k);
          const cb = el("input", {
            type: "checkbox",
            checked: state.checked.has(id),
            onchange: () => {
              if (cb.checked) state.checked.add(id);
              else state.checked.delete(id);
              save();
              updateProgress();
              if (state.status !== "all") applyFilters();
            },
          });
          tierCbs.push(cb);
          return el("label", { class: `pl-tier-row ${k}` },
            cb,
            el("span", { class: `pl-tier-badge ${k}` }, `${lbl} · ${t[hKey]}h`),
            el("span", { class: "pl-tier-text" }, t[k]));
        });

        const chips = [];
        const chipEls = (t.skillIds || []).map((sid) => {
          const sk = api.skill(sid);
          const title = sk ? (sk.en || sk.name) : sid;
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

        const hasXl = !!window.CROSSLINKS_DATA?.byPlan?.[t.id];
        const card = el("article", {
          class: `pl-topic${hasXl ? " has-xlinks" : ""}`,
          id: `plan-topic-${t.id}`,
          onpointerenter: hasXl ? () => window.SkillTreeEdgeRails?.hoverPreview?.("plan", t.id, card) : null,
          onpointerleave: hasXl ? () => window.SkillTreeEdgeRails?.hoverEnd?.("plan") : null,
          onclick: (e) => {
            if (e.target.closest("button, a, input")) return;
            api?.onSelectItem?.("plan", t.id, card);
          },
        },
          el("header", { class: "pl-topic-head" },
            el("label", { class: "pl-quick-check" }, quickCb),
            el("span", { class: "pl-wk-badge" }, `Wk ${t.week}`),
            el("h3", {}, t.title),
            hrsPill,
            statusEl),
          el("div", { class: "pl-tiers" }, tierRows),
          el("footer", { class: "pl-topic-foot" },
            el("div", { class: "pl-foot-row" },
              el("span", { class: "pl-foot-lbl" }, "Institutions:"),
              t.institutions.map((inst) => el("span", { class: "pl-inst-chip" }, inst))),
            t.unlocks.length ? el("div", { class: "pl-foot-row" },
              el("span", { class: "pl-foot-lbl" }, "Unlocks:"),
              t.unlocks.map((u) => el("span", { class: "pl-unlock-tag" }, u))) : null,
            chipEls.length ? el("div", { class: "pl-foot-row" },
              el("span", { class: "pl-foot-lbl" }, "Skill Map:"),
              chipEls) : null,
            (() => {
              const pXl = window.CROSSLINKS_DATA?.byPlan?.[t.id];
              return pXl ? window.SkillTreeCrosslinks?.renderChips({
                groups: [
                  { tab: "cs2023", label: "CS2023", ids: pXl.cs2023 },
                  { tab: "dsmai", label: "DSMAI", ids: pXl.dsmai },
                ],
                navigate: (h) => api?.navigate?.(h),
                isSkillLearned: (sid) => api?.isLearned?.(sid),
              }) : null;
            })()));

        const searchText = [
          phase.id, phase.title, `week ${t.week}`, `wk ${t.week}`, t.week, t.title,
          t.base, t.med, t.hard, ...t.institutions, ...t.unlocks, ...(t.skillIds || []),
        ].join(" ").toLowerCase();

        const tn = { topic: t, phaseId: phase.id, el: card, quickCb, tierCbs, statusEl, hrsEl: hrsPill, searchText, chips };
        topicNodes.push(tn);
        pn.topicNodes.push(tn);
        pBody.append(card);
      }

      if (phase.summary) pBody.append(el("p", { class: "pl-phase-summary" }, phase.summary));
      listWrap.append(pEl);
    }

    root.replaceChildren(header, listWrap);
    updateProgress();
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
    const pTarget = phaseNodes.find((p) => p.phase.id === id);
    const tTarget = topicNodes.find((t) => t.topic.id === id);
    const node = pTarget?.el || tTarget?.el;
    if (!node) return;
    if (node.hidden) {
      state.query = "";
      state.status = "all";
      const s = document.getElementById("plan-search");
      if (s) s.value = "";
      const sel = document.getElementById("plan-status");
      if (sel) sel.value = "all";
      applyFilters();
    }
    if (tTarget) {
      const parentP = phaseNodes.find((p) => p.phase.id === tTarget.phaseId);
      if (parentP) parentP.el.open = true;
    } else if (pTarget) {
      pTarget.el.open = true;
    }
    node.scrollIntoView({ block: "center", behavior: "smooth" });
    flashEl(node);
  }

  function getSummary() {
    const d = data || window.CURRICULUM_2YR_DATA;
    let doneHrs = 0;
    let totalHrs = d?.budget?.totalPlanHrs || 0;
    let topicsDone = 0;
    let topicsTotal = 0;
    if (!d?.phases) return { doneHrs, totalHrs, topicsDone, topicsTotal };
    let sumTotal = 0;
    for (const phase of d.phases) {
      for (const t of phase.topics || []) {
        topicsTotal++;
        sumTotal += t.totalHrs || 0;
        let allDone = true;
        for (const [k, hrsKey] of [["base", "baseHrs"], ["med", "medHrs"], ["hard", "hardHrs"]]) {
          if (state.checked.has(`${t.id}:${k}`)) doneHrs += t[hrsKey] || 0;
          else allDone = false;
        }
        if (allDone) topicsDone++;
      }
    }
    if (!totalHrs) totalHrs = sumTotal;
    return { doneHrs, totalHrs, topicsDone, topicsTotal };
  }

  function reloadFromStorage() {
    loadFromStorage();
    if (!built) return;
    for (const tn of topicNodes) {
      tn.tierCbs.forEach((cb, idx) => {
        const k = ["base", "med", "hard"][idx];
        cb.checked = state.checked.has(`${tn.topic.id}:${k}`);
      });
    }
    updateProgress();
    applyFilters();
  }

  function reset() {
    state.checked.clear();
    save();
    if (!built) return;
    for (const tn of topicNodes) tn.tierCbs.forEach((c) => { c.checked = false; });
    updateProgress();
    applyFilters();
  }

  return {
    init(a) {
      api = a;
      root = document.getElementById("plan-view");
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
