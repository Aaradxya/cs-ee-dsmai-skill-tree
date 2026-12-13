// CS × CE × EE Skill Tree — knowledge map of one skill: the table of contents of an authoritative book, course or
// official doc (data/outlines/, checked against the source pages), plus branches from other sources that fill gaps in
// the skill's description. Drawn as a mind map with markmap (vendor/, MIT) or as a plain outline. The outlines, d3
// and markmap load on first use so the main page stays light. app.js calls init() once, section(skill) for the
// detail panel and open(id) for deep links (#skill/<id>/guide).
window.SkillTreeGuide = (() => {
  "use strict";

  let api = null;
  const PREF = "cs-math-skilltree/guide";
  const KIND = { book: "Textbook", course: "Course", notes: "Lecture Notes", docs: "Official Docs" };
  const FILL_COLOR = "#c26a00";
  const pref = { lang: "en" };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(PREF) || "{}")); } catch { /* storage blocked */ }
  const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch { /* ignore */ } };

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
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sourceLine = (s) => `${KIND[s.kind] || s.kind} "${s.title}"${s.by ? ` by ${s.by}` : ""}${s.year ? ` (${s.year})` : ""}`;

  // ── lazy loading ──────────────────────────────────────────────────
  let loading = null;
  const script = (src) => new Promise((resolve, reject) => {
    const s = el("script", { src });
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Failed to load: ${src}`));
    document.head.append(s);
  });
  function load() {
    loading ||= (async () => {
      if (!window.SKILLTREE_OUTLINES) await script("outlines.js");
      if (!window.markmap) { await script("vendor/d3-7.9.0.min.js"); await script("vendor/markmap-view-0.18.12.js"); }
    })().catch((e) => { loading = null; throw e; });
    return loading;
  }

  // ── panel section ─────────────────────────────────────────────────
  function section(s) {
    const g = s.guide;
    if (!g) {
      return el("section", { class: "p-sec" },
        el("h3", {}, "Knowledge Map"),
        el("p", { class: "pending" }, "The knowledge map for this skill is still being prepared."));
    }
    return el("section", { class: "p-sec guide-sec" },
      el("h3", {}, "Knowledge Map", el("span", { class: "h-note" }, `${g.branches} branches · ${g.points} topics`)),
      el("p", { class: "guide-src" }, `Organized from the table of contents of ${sourceLine(g.source)}`,
        g.fills ? `, plus ${g.fills} supplemental branch${g.fills === 1 ? "" : "es"} from ${g.sources - 1} other source${g.sources - 1 === 1 ? "" : "s"}` : "", "."),
      el("ol", { class: "guide-preview" }, g.preview.map((t) => el("li", {}, t)),
        g.branches > g.preview.length ? el("li", { class: "more" }, `…${g.branches} total`) : null),
      el("button", { class: "btn", onclick: () => open(s.id) }, "Open Knowledge Map"));
  }

  // ── dialog ────────────────────────────────────────────────────────
  let dlg = null;
  let ui = {};
  let cur = null; // { s, o, index: Map(skill number -> entry), origins: Map(entry -> source path), main }
  let mm = null;

  function build() {
    const langBtn = (value, text) => el("button", { "data-lang": value, "aria-pressed": "false",
      onclick: () => { pref.lang = value; savePref(); draw(); } }, text);
    ui = {
      title: el("h2", { id: "guide-title" }),
      en: el("div", { class: "g-en", lang: "en" }),
      svg: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      status: el("p", { class: "g-status", role: "status" }),
      sources: el("ul", { class: "g-sources" }),
      mapping: el("tbody"),
      coverage: el("ul", { class: "g-coverage" }),
      omitted: el("p", { class: "g-omitted" }),
    };
    ui.svg.setAttribute("class", "g-svg");
    ui.svg.setAttribute("aria-label", "Knowledge map: scroll or pinch to zoom, drag to pan");
    dlg = el("dialog", { class: "guide", "aria-labelledby": "guide-title" },
      el("header", { class: "g-head" },
        el("div", { class: "g-titles" }, ui.title, ui.en),
        el("div", { class: "seg", role: "group", "aria-label": "Heading language" }, langBtn("en", "English"), langBtn("both", "Bilingual"), langBtn("zh", "Chinese")),
        el("button", { class: "icon-btn", "aria-label": "Close knowledge map", onclick: () => dlg.close() }, "×")),
      el("div", { class: "g-body" },
        el("div", { class: "g-stage" }, ui.svg, ui.status,
          el("div", { class: "zoom-ctl", role: "group", "aria-label": "Knowledge map zoom" },
            el("button", { class: "icon-btn", "aria-label": "Zoom in", onclick: () => mm?.rescale(1.25) }, "+"),
            el("button", { class: "icon-btn", "aria-label": "Zoom out", onclick: () => mm?.rescale(0.8) }, "−"),
            el("button", { class: "icon-btn", "aria-label": "Fit to view", title: "Fit to view", onclick: () => mm?.fit() }, "⤢"))),
        el("aside", { class: "g-side", "aria-label": "Sources and coverage" },
          el("p", { class: "g-numbering" }, "Sections are numbered from 1 within this skill; original source numbers are shown in the mapping table below."),
          el("section", {}, el("h3", {}, "Sources"), ui.sources),
          el("details", { class: "g-mapping" },
            el("summary", {}, "Section-to-Source Mapping"),
            el("table", {}, el("caption", { class: "sr-only" }, "Mapping between skill sections and original source locations"),
              el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Skill Section"), el("th", { scope: "col" }, "Original Location"))),
              ui.mapping)),
          el("section", {}, el("h3", {}, "Topic Coverage", el("span", { class: "h-note" }, "Click a section to locate it on the map")), ui.coverage),
          ui.omitted)));
    dlg.addEventListener("close", () => {
      mm?.destroy();
      mm = null;
      ui.svg.replaceChildren();
      if (cur) api.onClose?.(cur.s.id);
      cur = null;
    });
    document.body.append(dlg);
  }

  async function open(id) {
    const s = api.skill(id);
    if (!s?.guide) return;
    if (!dlg) build();
    ui.title.textContent = `${s.en || s.name} — Knowledge Map`;
    ui.en.textContent = "";
    ui.status.textContent = "Loading knowledge map…";
    ui.status.hidden = false;
    ui.sources.replaceChildren();
    ui.mapping.replaceChildren();
    ui.coverage.replaceChildren();
    ui.omitted.textContent = "";
    if (!dlg.open) dlg.showModal();
    api.onOpen?.(id);
    try { await load(); } catch (e) { ui.status.textContent = `${e.message}. Ensure outlines.js and vendor/ are in the same folder as index.html.`; return; }
    const o = window.SKILLTREE_OUTLINES[id];
    const index = new Map();
    const origins = new Map();
    for (const br of o.outline) {
      const source = o.sources.find(s => s.key === br.src);
      (function walk(it, parents = []) {
        const path = [...parents, it];
        index.set(it.number, it);
        origins.set(it, { source, path });
        (it.items || []).forEach(child => walk(child, path));
      })(br);
    }
    cur = { s, o, index, origins, main: o.sources[0].key };
    ui.status.hidden = true;
    renderSide();
    draw();
  }

  // ── labels ────────────────────────────────────────────────────────
  function label(it) {
    const orig = esc(it.title);
    const zh = it.zh ? esc(it.zh) : "";
    if (pref.lang === "en" || !zh) return orig;
    if (pref.lang === "zh") return zh;
    return `${orig}<span class="gm-orig" lang="zh">${zh}</span>`;
  }
  const refHtml = (it) => `<span class="gm-ref">${esc(it.number)}</span>`;
  function originText(it) {
    const { source, path } = cur.origins.get(it);
    return `${source.key} (${source.title}): ` + path.map(p =>
      `${p.ref ? `${p.ref} ` : ""}${p.title}${p.ref ? "" : " (unnumbered)"}`).join(" › ");
  }
  const fillTag = (br) => (br.src !== cur.main ? `<span class="gm-fill">Supp·${esc(br.src)}</span>` : "");

  // ── mind map: everything expanded and fitted to the window; zoom and pan from there ──
  async function draw() {
    if (!cur) return;
    for (const b of dlg.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === pref.lang));
    const color = api.color(cur.s.id);
    const node = (it, br) => ({
      content: `<span title="${esc(originText(it))}" data-section="${esc(it.number)}">${it === br ? fillTag(br) : ""}${refHtml(it)}${label(it)}</span>`,
      payload: { entry: it, color: br.src === cur.main ? null : FILL_COLOR },
      children: (it.items || []).map((c) => node(c, br)),
    });
    const data = { content: `<strong>${esc(cur.s.en || cur.s.name)}</strong>`, payload: {}, children: cur.o.outline.map((br) => node(br, br)) };
    const opts = {
      duration: 300,
      maxWidth: 300,
      paddingX: 10,
      spacingVertical: 6,
      spacingHorizontal: 64,
      maxInitialScale: 1.25,
      pan: false, // the wheel zooms and dragging pans, as on the skill map
      color: (n) => n.payload?.color || color,
    };
    if (!mm) mm = new window.markmap.Markmap(ui.svg, opts);
    else { mm.setOptions(opts); await mm.setHighlight(); }
    await mm.setData(data);
    await mm.fit();
  }

  // ── side: sources and coverage ────────────────────────────────────
  function renderSide() {
    const { o } = cur;
    ui.sources.replaceChildren(...o.sources.map((s) => el("li", {},
      el("span", { class: `g-key${s.key === cur.main ? "" : " fill"}` }, s.key === cur.main ? `${s.key} Primary` : `${s.key} Supp`),
      el("div", {},
        el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title),
        el("div", { class: "g-by" }, [KIND[s.kind] || s.kind, s.by, s.year].filter(Boolean).join(" · ")),
        s.why ? el("div", { class: "g-why" }, s.why) : null,
        (s.toc_urls || []).filter((u) => u !== s.url).length
          ? el("div", { class: "g-toc" }, "TOC sources: ", (s.toc_urls || []).filter((u) => u !== s.url).map((u, i) =>
            el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, `Link ${i + 1}`)))
          : null))));
    ui.mapping.replaceChildren(...[...cur.index.values()].map(it => {
      const { source } = cur.origins.get(it);
      return el("tr", { "data-section": it.number },
        el("td", {}, el("button", { class: "g-section-link", onclick: () => reveal(it) }, `${it.number} ${it.title || it.zh}`)),
        el("td", {}, el("a", { href: source.url, target: "_blank", rel: "noopener noreferrer" }, originText(it))));
    }));
    ui.coverage.replaceChildren(...o.coverage.map((c) => {
      const hits = (c.sections || []).map(number => cur.index.get(number)).filter(Boolean);
      return el("li", { class: hits.length ? "" : "gap" },
        el("span", { class: "g-topic" }, hits.length ? "✓ " : "— ", c.topic),
        hits.length ? el("span", { class: "g-refs" }, hits.map(it => el("button", {
          class: `g-ref${cur.origins.get(it).source.key === cur.main ? "" : " fill"}`, title: originText(it),
          "data-section": it.number, onclick: () => reveal(it),
        }, `${it.number} ${it.title || it.zh}`))) : null,
        c.note ? el("span", { class: "g-note" }, c.note) : null);
    }));
    ui.omitted.textContent = o.omitted ? `Omitted: ${o.omitted}` : "";
  }

  // Centre one entry on the map and highlight it (unfolding its branch if the reader folded it).
  async function reveal(entry) {
    if (!mm) return;
    let found = null;
    const path = [];
    (function walk(n) {
      if (found) return;
      path.push(n);
      if (n.payload?.entry === entry) found = [...path];
      else (n.children || []).forEach(walk);
      path.pop();
    })(mm.state.data);
    if (!found) return;
    if (found.slice(0, -1).some((n) => n.payload?.fold)) {
      for (const n of found.slice(0, -1)) n.payload = { ...n.payload, fold: 0 };
      await mm.renderData();
    }
    const target = found[found.length - 1];
    await mm.setHighlight(target);
    await mm.centerNode(target);
  }

  return {
    init(a) { api = a; },
    section,
    open,
    isOpen: () => !!dlg?.open,
  };
})();
