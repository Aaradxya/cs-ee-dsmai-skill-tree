// Build the skill tree used by src/web/.
//
// Inputs
//   data/source/chatgpt-outputs/knowledge-map-data.json  ChatGPT original (read-only): nodes, descriptions, related edges, routes
//   data/curation/prereqs.txt        required / recommended prerequisites per skill (hand-curated)
//   data/curation/prereq-notes.json  why each prerequisite is required / recommended (optional)
//   data/curation/names-en.tsv       English names
//   data/curation/learning-resources.json  reviewed English corrections and Chinese learning resources
//   data/research/nodes/<id>.json    reviewed research: learning resource + real-course prerequisite evidence
//   data/exercises/*.json            one exercise per skill
//   data/outlines/<id>.json          knowledge map per skill: checked table of contents of authoritative sources
// Outputs
//   output/skilltree.json            merged data (for reuse)
//   src/web/data.js                  same data plus layout, as window.SKILLTREE
//   output/outlines.json, src/web/outlines.js   the knowledge maps (window.SKILLTREE_OUTLINES, loaded on demand)
//
// Layout: one horizontal lane per domain, one column per "step". A skill's step is the longest chain of
// required prerequisites leading to it (step 1 = nothing required), so a column can only be unlocked after
// the columns to its left. Recommended prerequisites do not move cards; the page shows them on focus.
// Within each lane ELK's layered algorithm (partitioned by step) orders the cards to keep edges short.
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ELK from "elkjs/lib/elk.bundled.js";
import { readLearningPaths } from "./learning-paths.mjs";
import { numberOutline } from "./outline-sections.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rel = (...p) => path.join(ROOT, ...p);
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8").replace(/^﻿/, ""));

const COURSE_BRANCHES = new Set(["M.1.6", "M.6.2", "M.6.3", "A.2.3"]);
const CARD_W = 176;
const CARD_H = 58;
const COL_W = CARD_W + 56;
const LANE_PAD_Y = 16;

const DOMAIN_COLORS = {
  M: "#2f7fd1", F: "#7a5bd6", P: "#1f9d74", C: "#d1792f", D: "#b8952a", A: "#c2499a",
  S: "#d0463b", H: "#5f7f22", V: "#1c97ad", I: "#7b7f8c", X: "#9a6b4f",
  N: "#5a6fa8", E: "#2f8a4e", // physics and EE, added 2026-11-22
};
// Domains added in partition.json come after the original ones in the source; this puts them next to the domain they build on.
const DOMAIN_ORDER = ["M", "N", "F", "P", "C", "D", "A", "S", "H", "E", "V", "I", "X"];

// Short names for compact labels (overview roads, "先学" hints).
const SHORT = {
  M1: "Math: Analysis", M2: "Math: Algebra & Discrete", M3: "Math: Prob & Opt", F: "Theory", P: "Programming", C: "Systems & Net", D: "Data",
  A: "AI & ML", S: "Security", H: "Hardware & Embedded", V: "Graphics & HCI", I: "Info Systems", X: "Interdisciplinary",
  N: "Physics", E: "ECE & EE",
};

// Lanes = domains, except mathematics (57 skills), which is split by branch so each lane stays readable.
const LANES = [
  { id: "M1", domain: "M", prefixes: ["M.1", "M.2"], name: "Math · Calculus, Analysis & DEs", en: "Math · Calculus, Analysis & DEs" },
  { id: "M2", domain: "M", prefixes: ["M.3", "M.4", "M.5"], name: "Math · Algebra, Geometry & Discrete Math", en: "Math · Algebra, Geometry & Discrete Math" },
  { id: "M3", domain: "M", prefixes: ["M.6", "M.7", "M.8"], name: "Math · Probability, Statistics, Optimization & Numerics", en: "Math · Probability, Statistics, Optimization & Numerics" },
];
const laneOf = (s) => LANES.find((l) => l.prefixes.some((p) => s.id.startsWith(p + ".")))?.id || s.domain;

function fail(msg) {
  console.error("BUILD ERROR:", msg);
  process.exit(1);
}
// TREE_DRAFT=1: while new skills are being researched, a missing learning path or resource review is a warning, so
// the intermediate tools (outline batches, learning-path archiving, scope check) can read a fresh output. The output
// is marked meta.draft; never publish a draft build.
const DRAFT = process.env.TREE_DRAFT === "1";
const drafts = [];
const incomplete = (msg) => (DRAFT ? drafts.push(msg) : fail(msg));

// ── load ─────────────────────────────────────────────────────────────
const src = readJson(rel("data/source/chatgpt-outputs/knowledge-map-data.json"));
// Partition changes on top of the read-only original (data/curation/partition.json): skills merged into another,
// skills dropped, and node fields rewritten or new nodes added. The files under data/ already use the resulting ids
// (scripts/merge_skills.py moves them); here the original's nodes, edges and routes are reshaped to match.
const partition = readJson(rel("data/curation/partition.json"));
const removed = new Set([...Object.keys(partition.merged), ...Object.keys(partition.dropped)]);
const mapId = (id) => (id in partition.dropped ? null : partition.merged[id] || id);
const srcIds = new Set(src.nodes.map((n) => n.id));
for (const [a, k] of Object.entries(partition.merged)) if (removed.has(k) || !srcIds.has(k)) fail(`partition: ${a} merged into missing ${k}`);
const added = Object.entries(partition.nodes).filter(([id]) => !srcIds.has(id));
for (const [id, n] of added) {
  for (const f of ["parent", "domain", "name", "desc", "levels"]) if (!n[f]) fail(`partition: new node ${id} lacks ${f}`);
  // a new node may hang under an original node, under another new node (new domains and branches), or at the root
  if (n.parent !== "ROOT" && !srcIds.has(n.parent) && !(n.parent in partition.nodes)) fail(`partition: new node ${id} has unknown parent ${n.parent}`);
}
const srcNodes = [
  ...src.nodes.filter((n) => !removed.has(n.id)).map((n) => ({ ...n, ...(partition.nodes[n.id] || {}) })),
  ...added.map(([id, n]) => ({ id, kind: "主题", children: [], ...n })),
];
const srcEdges = [];
const edgeSeen = new Set();
for (const e of src.edges) {
  const s = mapId(e.source), t = mapId(e.target);
  if (!s || !t || s === t || edgeSeen.has(`${e.type}|${s}|${t}`)) continue;
  edgeSeen.add(`${e.type}|${s}|${t}`);
  srcEdges.push({ ...e, source: s, target: t });
}
const nodes = new Map(srcNodes.map((n) => [n.id, n]));
const isSkill = (n) => n.kind === "主题" || COURSE_BRANCHES.has(n.id);
const skills = srcNodes.filter(isSkill);
const skillIds = new Set(skills.map((n) => n.id));
// Description items are split on 、，,；;。 everywhere (scope, learning paths); a separator inside
// parentheses would cut one knowledge point in two, so descriptions must not contain one.
for (const n of skills) if (/[（(][^）)]*[、，,；;][^）)]*[）)]/.test(n.desc)) fail(`${n.id}: separator inside parentheses in description: ${n.desc}`);
// Description items that are notes rather than knowledge points (scope.json "meta"): excluded from learning-path topics.
const descNotesOf = new Map(Object.entries(readJson(rel("data/curation/scope.json")).skills).map(([id, e]) => [id, e.meta || []]));

const en = new Map();
for (const line of fs.readFileSync(rel("data/curation/names-en.tsv"), "utf8").split(/\r?\n/)) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [id, name] = line.split("\t");
  en.set(id.trim(), name.trim());
}

const prereqs = new Map();
for (const [i, raw] of fs.readFileSync(rel("data/curation/prereqs.txt"), "utf8").split(/\r?\n/).entries()) {
  const line = raw.replace(/#.*/, "").trim();
  if (!line) continue;
  const [id, req = "", rec = "", status = "draft"] = line.split("|").map((s) => s.trim());
  const ids = (s) => s.split(/\s+/).filter(Boolean);
  if (prereqs.has(id)) fail(`prereqs.txt line ${i + 1}: duplicate ${id}`);
  prereqs.set(id, { required: ids(req), recommended: ids(rec), status });
}

const notesPath = rel("data/curation/prereq-notes.json");
const notes = fs.existsSync(notesPath) ? readJson(notesPath) : {};

const research = new Map();
const researchDir = rel("data/research/nodes");
if (fs.existsSync(researchDir)) {
  for (const f of fs.readdirSync(researchDir).filter((f) => f.endsWith(".json"))) {
    const r = readJson(path.join(researchDir, f));
    research.set(r.id, r);
  }
}

const exercises = new Map();
const exDir = rel("data/exercises");
if (fs.existsSync(exDir)) {
  for (const f of fs.readdirSync(exDir).filter((f) => f.endsWith(".json"))) {
    for (const ex of readJson(path.join(exDir, f))) {
      if (exercises.has(ex.id)) fail(`exercise for ${ex.id} appears twice`);
      exercises.set(ex.id, ex);
    }
  }
}

// ── validate prerequisites ───────────────────────────────────────────
for (const s of skills) if (!prereqs.has(s.id)) fail(`prereqs.txt has no line for skill ${s.id}`);
for (const [id, p] of prereqs) {
  if (!skillIds.has(id)) fail(`prereqs.txt: ${id} is not a skill`);
  for (const q of [...p.required, ...p.recommended]) {
    if (!skillIds.has(q)) fail(`prereqs.txt: ${id} lists unknown skill ${q}`);
    if (q === id) fail(`prereqs.txt: ${id} lists itself`);
  }
  const both = p.required.filter((q) => p.recommended.includes(q));
  if (both.length) fail(`prereqs.txt: ${id} lists ${both} as both required and recommended`);
  if (!["draft", "verified"].includes(p.status)) fail(`prereqs.txt: ${id} has unknown status ${p.status}`);
}
for (const id of exercises.keys()) if (!skillIds.has(id)) fail(`exercise for unknown skill ${id}`);

// Stage = longest prerequisite chain. Throws on a cycle.
function longestPath(edgesOf) {
  const memo = new Map();
  const visiting = new Set();
  const visit = (id, trail) => {
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) fail(`prerequisite cycle: ${[...trail, id].join(" -> ")}`);
    visiting.add(id);
    let best = 1;
    for (const q of edgesOf(id)) best = Math.max(best, visit(q, [...trail, id]) + 1);
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };
  for (const s of skills) visit(s.id, []);
  return memo;
}
const step = longestPath((id) => prereqs.get(id).required);

// Original ChatGPT candidates that were dropped, for the change log.
const originalPrereq = new Map();
for (const e of srcEdges) {
  if (e.type !== "prereq") continue;
  if (!originalPrereq.has(e.target)) originalPrereq.set(e.target, []);
  originalPrereq.get(e.target).push(e);
}
const reasonOf = new Map(srcEdges.filter((e) => e.type === "prereq").map((e) => [`${e.source}>${e.target}`, e.reason]));

// ── assemble skills ──────────────────────────────────────────────────
function ancestry(n) {
  const out = [];
  for (let p = nodes.get(n.parent); p && p.id !== "ROOT"; p = nodes.get(p.parent)) out.unshift({ id: p.id, name: p.name, en: en.get(p.id) || "" });
  return out;
}

function prereqEntry(id, q, kind) {
  const note = notes[id]?.[q];
  return { id: q, why: note || reasonOf.get(`${q}>${id}`) || "", kind };
}

const learningPaths = readLearningPaths(rel("data/curation/learning-paths"), new Map(skills.map(s => [s.id, { ...s, descNotes: descNotesOf.get(s.id) || [] }])));
for (const skill of skills) {
  const record = learningPaths.get(skill.id);
  if (!record) { incomplete(`missing bilingual learning path for ${skill.id}`); continue; }
  for (const lang of ["zh", "en"]) for (const topic of record.routes[lang].gaps) {
    if (!record.crossLanguageFallbacks.some(f => f.lang_missing === lang && f.topic === topic)) {
      fail(`${skill.id}: unresolved ${lang} learning topic ${topic}`);
    }
  }
}

// Curated learning resources override only learning links, never prerequisite evidence.
const resourceReview = readJson(rel("data/curation/learning-resources.json"));
for (const [id, entry] of Object.entries(resourceReview.chinese)) {
  if (!skillIds.has(id)) fail(`unknown Chinese resource skill ${id}`);
  if (!resourceReview.chineseCatalog[entry.source]) fail(`unknown resource source ${entry.source} for ${id}`);
}
for (const id of Object.keys(resourceReview.supplementary || {})) {
  if (!skillIds.has(id)) fail(`unknown supplementary resource skill ${id}`);
}
for (const id of Object.keys(resourceReview.english)) {
  if (!skillIds.has(id)) fail(`unknown resource review skill ${id}`);
}
for (const id of Object.keys(resourceReview.chineseGaps)) {
  if (!skillIds.has(id)) fail(`unknown Chinese resource gap ${id}`);
}
for (const id of skillIds) {
  if (!resourceReview.english[id]?.review) incomplete(`missing English resource review for ${id}`);
  if (!!resourceReview.chinese[id] === !!resourceReview.chineseGaps[id]) incomplete(`specify one Chinese resource or gap for ${id}`);
}
function resourceOf(resource) {
  if (!resource?.url) return null;
  const { tier, title, url, lang, free, covers, access, note, role } = resource;
  if (!["http:", "https:"].includes(new URL(url).protocol)) fail(`invalid learning URL ${url}`);
  return { tier, title, url, lang, free, covers, access, note, role };
}
function learningResources(id, research) {
  const { review, ...changes } = resourceReview.english[id] || {};
  const entry = resourceReview.chinese[id];
  const zh = entry ? { ...resourceReview.chineseCatalog[entry.source], covers: entry.covers } : research?.zh_alt;
  return {
    resource: resourceOf({ ...research?.resource, ...changes }),
    zhAlt: resourceOf(zh ? { tier: "website", lang: "zh", free: null, ...zh } : null),
    zhResourceNote: resourceReview.chineseGaps[id] || "",
    extraResources: (resourceReview.supplementary?.[id] || []).map(resourceOf),
    learningPath: learningPaths.get(id) || null,
  };
}

// Knowledge maps: per skill, the table of contents of one authoritative book / course / official doc, plus branches
// from other sources that fill gaps in the description. Titles were checked against the pages they were copied
// from by scripts/check_outlines.py before landing in data/outlines/.
const outlines = new Map();
const outlineDir = rel("data/outlines");
if (fs.existsSync(outlineDir)) {
  for (const f of fs.readdirSync(outlineDir).filter((f) => f.endsWith(".json"))) {
    const o = readJson(path.join(outlineDir, f));
    if (!skillIds.has(o.id)) fail(`outline ${f}: unknown skill ${o.id}`);
    const keys = o.sources.map((s) => s.key);
    if (new Set(keys).size !== keys.length) fail(`outline ${o.id}: duplicate source keys`);
    for (const s of o.sources) resourceOf({ ...s, tier: s.kind });
    const walk = (items) => {
      for (const it of items) {
        if (!it.title) fail(`outline ${o.id}: entry without title`);
        walk(it.items || []);
      }
    };
    for (const br of o.outline) if (!keys.includes(br.src)) fail(`outline ${o.id}: branch ${br.title} has unknown source ${br.src}`);
    walk(o.outline);
    outlines.set(o.id, { ...o, ...numberOutline(o) });
  }
}
const leafCount = (items) => items.reduce((n, it) => n + (it.items?.length ? leafCount(it.items) : 1), 0);
function guideOf(id) {
  const o = outlines.get(id);
  if (!o) return null;
  const main = o.sources[0];
  return {
    source: { kind: main.kind, title: main.title, by: main.by || "", year: main.year || null },
    sources: o.sources.length,
    branches: o.outline.length,
    points: leafCount(o.outline),
    fills: o.outline.filter((b) => b.src !== main.key).length,
    preview: o.outline.slice(0, 8).map((b) => b.title || b.zh),
  };
}
// What the page needs to draw one map; loaded lazily from src/web/outlines.js.
const pageOutline = (o) => ({
  sources: o.sources.map(({ key, kind, title, by, year, url, toc_urls, why }) => ({ key, kind, title, by, year, url, toc_urls, why })),
  outline: o.outline,
  coverage: o.coverage || [],
  omitted: o.omitted || "",
});

const unlocks = new Map(skills.map((s) => [s.id, []]));
for (const [id, p] of prereqs) for (const q of p.required) unlocks.get(q).push(id);
// reach = how many skills sit downstream through required edges; used to rank "learn this first".
function downstream(id, seen = new Set()) {
  for (const d of unlocks.get(id)) if (!seen.has(d)) { seen.add(d); downstream(d, seen); }
  return seen;
}

// Scope against three curriculum standards (data/curation/scope.json; scripts/check_scope.py checks every citation):
// CS2023 for computer science, CE2016 for computer engineering, the Chinese national standard for electronic and
// electrical engineering (data/curation/standards-cn.json, 2026-11-22). Main tree = (1) at least half of the
// description items are CS2023 CS Core / KA Core topics, or (2) the skill is where a CS Core topic is taught, or
// (3) at least half of the items are in CE2016 units with core hours, or (4) the national standard lists the skill's
// field among what every student of that 专业类 must cover, or (5) a required prerequisite of such a skill.
// Everything else is optional. `standards` names the standards under which a skill is core in its own right.
const scopeData = readJson(rel("data/curation/scope.json")).skills;
for (const id of Object.keys(scopeData)) if (!skillIds.has(id)) fail(`scope entry for unknown skill ${id}`);
const cnSections = readJson(rel("data/curation/standards-cn.json")).sections;
const descItems = (desc) => desc.split(/[、，,；;。]/).map((x) => x.trim()).filter(Boolean);
const mainWhy = new Map();
const coreIn = new Map();
for (const n of skills) {
  const e = scopeData[n.id];
  if (!e) fail(`no scope entry for ${n.id}`);
  const items = descItems(n.desc);
  const matched = Object.keys(e.matched || {});
  const ceMatched = Object.keys(e.ce || {});
  for (const it of [...matched, ...ceMatched, ...(e.meta || [])]) if (!items.includes(it)) fail(`scope item of ${n.id} not in its description: ${it}`);
  const counted = items.length - (e.meta || []).length;
  const why = [], std = [];
  if (matched.length * 2 >= counted) { why.push(`${matched.length} of ${counted} description topics map to CS2023 core topics`); std.push("CS2023"); }
  else if (e.hosts) { why.push(`Covers a CS2023 CS Core topic (${e.hosts[0]})`); std.push("CS2023"); }
  if (ceMatched.length * 2 >= counted) { why.push(`${ceMatched.length} of ${counted} description topics map to CE2016 core-hour knowledge units`); std.push("CE2016"); }
  for (const [sec, field] of e.cn || []) {
    const c = cnSections[sec];
    if (!c || !c.fields.includes(field)) fail(`${n.id}: national-standard citation ${sec} ${field} not in standards-cn.json`);
    why.push(`Required by Chinese National Standard ${c.std}: "${field}" (p. ${c.page})`);
    if (!std.includes("国标")) std.push("国标");
  }
  if (why.length) { mainWhy.set(n.id, why.join("；")); coreIn.set(n.id, std); }
}
const ownCore = mainWhy.size;
const skillName = new Map(skills.map((n) => [n.id, en.get(n.id) || n.name]));
for (const queue = [...mainWhy.keys()]; queue.length;) {
  const id = queue.shift();
  for (const q of prereqs.get(id).required) {
    if (!mainWhy.has(q)) { mainWhy.set(q, `Required prerequisite for "${skillName.get(id)}"`); queue.push(q); }
  }
}
const scopeOf = (id) => mainWhy.get(id) || `Elective: ${scopeData[id].note || "Not listed in CS2023, CE2016, or Chinese National Standard core requirements"}`;

const granularity = readJson(rel("data/curation/granularity.json")).skills;
for (const id of Object.keys(granularity)) if (!skillIds.has(id)) fail(`granularity for unknown skill ${id}`);
for (const n of skills) {
  const g = granularity[n.id];
  if (!g) { incomplete(`missing granularity decision for ${n.id}`); continue; }
  if (g.description !== n.desc || g.name !== n.name) fail(`stale granularity decision for ${n.id}`);
  if (!["课程单元", "基础模块", "进阶模块", "教材单元"].includes(g.unit) || !g.source_title || !g.url || !g.evidence) fail(`incomplete granularity evidence for ${n.id}`);
}

const out = skills.map((n) => {
  const p = prereqs.get(n.id);
  const r = research.get(n.id);
  const dropped = (originalPrereq.get(n.id) || [])
    .map((e) => e.source)
    .filter((q) => !p.required.includes(q) && !p.recommended.includes(q));
  return {
    id: n.id,
    name: n.name,
    en: en.get(n.id) || "",
    domain: n.domain,
    lane: laneOf(n),
    path: ancestry(n),
    levels: n.levels,
    entry: Math.min(...n.levels),
    desc: n.desc,
    descNotes: descNotesOf.get(n.id) || [],
    milestones: n.milestones || null,
    optional: !mainWhy.has(n.id),
    scope: scopeOf(n.id),
    standards: coreIn.get(n.id) || [],
    required: p.required.map((q) => prereqEntry(n.id, q, "required")),
    recommended: p.recommended.map((q) => prereqEntry(n.id, q, "recommended")),
    prereqStatus: p.status,
    prereqSummary: notes[n.id]?._summary || "",
    requiredEvidence: r?.required_evidence || [],
    granularity: granularity[n.id],
    unlocks: unlocks.get(n.id),
    related: srcEdges
      .filter((e) => e.type === "related" && (e.source === n.id || e.target === n.id))
      .map((e) => ({ id: e.source === n.id ? e.target : e.source, why: partition.relatedReasons?.[`${e.source}>${e.target}`] || e.reason }))
      .filter((e) => skillIds.has(e.id)),
    step: step.get(n.id),
    reach: downstream(n.id).size,
    ...learningResources(n.id, r),
    courses: (r?.courses || []).map(({ school, course, url, prereq_text, prereq_kind }) => ({ school, course, url, prereq_text, prereq_kind })),
    exercise: exercises.get(n.id) || null,
    guide: guideOf(n.id),
    droppedOriginal: dropped,
  };
});
const byId = new Map(out.map((s) => [s.id, s]));

// Sanity: an advanced skill with no required prerequisite would show up as a "first step".
const suspicious = out.filter((s) => s.required.length === 0 && s.entry >= 2);
if (suspicious.length) console.warn("WARN entry>=D2 but no required prerequisite:", suspicious.map((s) => s.id).join(" "));

// ── layout ───────────────────────────────────────────────────────────
const laneOrder = srcNodes.filter((n) => n.parent === "ROOT")
  .sort((a, b) => DOMAIN_ORDER.indexOf(a.id) - DOMAIN_ORDER.indexOf(b.id))
  .flatMap((n) => (LANES.some((l) => l.domain === n.id) ? LANES.filter((l) => l.domain === n.id).map((l) => l.id) : [n.id]));
const elk = new ELK();
const lanes = [];
for (const d of laneOrder) {
  const members = out.filter((s) => s.lane === d);
  const memberIds = new Set(members.map((s) => s.id));
  const edges = [];
  for (const s of members) {
    for (const q of s.required) {
      if (memberIds.has(q.id)) edges.push({ id: `${q.id}>${s.id}`, sources: [q.id], targets: [s.id] });
    }
  }
  const graph = {
    id: d,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.partitioning.activate": "true",
      // keep disconnected groups in one layered drawing; packed side by side they would collide once x is snapped to steps
      "elk.separateConnectedComponents": "false",
      "elk.spacing.nodeNode": "14",
      "elk.layered.spacing.nodeNodeBetweenLayers": "60",
      "elk.layered.nodePlacement.strategy": "SIMPLE", // most compact of ELK's placers for this data (checked 2026-10-31)
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.padding": `[top=${LANE_PAD_Y},left=0,bottom=${LANE_PAD_Y},right=0]`,
    },
    children: members.map((s) => ({
      id: s.id,
      width: CARD_W,
      height: CARD_H,
      layoutOptions: { "elk.partitioning.partition": String(s.step) },
    })),
    edges,
  };
  const res = await elk.layout(graph);
  let maxY = 0;
  for (const c of res.children) {
    const s = byId.get(c.id);
    s.x = (s.step - 1) * COL_W; // columns are shared by all lanes
    s.y = Math.round(c.y);
    maxY = Math.max(maxY, s.y + CARD_H);
  }
  for (const a of members) for (const b of members) {
    if (a.id < b.id && a.x === b.x && Math.abs(a.y - b.y) < CARD_H) fail(`cards overlap in lane ${d}: ${a.id} ${b.id}`);
  }
  const custom = LANES.find((l) => l.id === d);
  const dn = nodes.get(custom ? custom.domain : d);
  lanes.push({
    id: d,
    domain: dn.id,
    name: custom ? custom.name : en.get(d) || dn.name,
    short: SHORT[d] || en.get(d) || dn.name,
    en: custom ? custom.en : en.get(d) || "",
    color: DOMAIN_COLORS[dn.id],
    optional: members.every((s) => s.optional),
    height: maxY + LANE_PAD_Y,
    count: members.length,
  });
}

const steps = Math.max(...out.map((s) => s.step));

// ── overview: one tile per lane, laid out by ELK on the lane-level dependency graph ──
// A road A → B counts the required edges from a skill in lane A to a skill in lane B. Between two lanes only
// the dominant direction drives the layout (ties and single edges are too weak to order whole regions);
// every directed pair is still kept so the page can show it on focus.
const OV_TILE_W = 232;
const OV_PAD_X = 14;
const OV_HEAD_H = 62;
const OV_FOOT_H = 66;
const mapW = (steps - 1) * COL_W + CARD_W;
// The tile's mini map keeps the real step columns (x) but squeezes heights, so tall lanes do not dominate.
const miniScale = (OV_TILE_W - 2 * OV_PAD_X) / mapW;
const miniScaleY = 0.085;
const laneOfSkill = new Map(out.map((s) => [s.id, s.lane]));
const roadCount = new Map();
for (const s of out) {
  for (const q of s.required) {
    const a = laneOfSkill.get(q.id);
    if (a !== s.lane) roadCount.set(`${a}>${s.lane}`, (roadCount.get(`${a}>${s.lane}`) || 0) + 1);
  }
}
const roads = [...roadCount].map(([k, count]) => {
  const [from, to] = k.split(">");
  return { from, to, count, dominant: count >= 2 && count > (roadCount.get(`${to}>${from}`) || 0) };
});
const tileH = (lane) => OV_HEAD_H + Math.round(lane.height * miniScaleY) + 12 + OV_FOOT_H;
const ov = await elk.layout({
  id: "overview",
  layoutOptions: {
    "elk.algorithm": "layered",
    "elk.direction": "RIGHT",
    // sources (regions with no prerequisite region) and the isolated one all start in column 1
    "elk.layered.layering.strategy": "LONGEST_PATH_SOURCE",
    "elk.separateConnectedComponents": "false",
    "elk.edgeRouting": "POLYLINE", // the page draws its own roads; orthogonal routing would widen the gaps
    "elk.spacing.nodeNode": "24",
    "elk.layered.spacing.nodeNodeBetweenLayers": "40",
    "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
    "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    "elk.padding": "[top=8,left=8,bottom=8,right=8]",
  },
  children: lanes.map((l) => ({ id: l.id, width: OV_TILE_W, height: tileH(l) })),
  edges: roads.filter((r) => r.dominant).map((r) => ({ id: `${r.from}>${r.to}`, sources: [r.from], targets: [r.to] })),
});
const layerXs = [...new Set(ov.children.map((c) => Math.round(c.x)))].sort((a, b) => a - b);
const overview = {
  width: Math.round(ov.width),
  height: Math.round(ov.height),
  tile: { w: OV_TILE_W, padX: OV_PAD_X, headH: OV_HEAD_H, footH: OV_FOOT_H, miniScale, miniScaleY },
  regions: ov.children.map((c) => ({
    lane: c.id, x: Math.round(c.x), y: Math.round(c.y), w: OV_TILE_W, h: Math.round(c.height),
    layer: layerXs.indexOf(Math.round(c.x)) + 1,
  })),
  roads,
};
console.log(`overview ${overview.width}x${overview.height} columns:`,
  layerXs.map((x, i) => `${i + 1}[${overview.regions.filter((r) => r.layer === i + 1).map((r) => r.lane).join(" ")}]`).join(" "));

const verifiedPrereqs = out.filter((s) => s.prereqStatus === "verified").length;
const data = {
  meta: {
    built: new Date().toISOString().slice(0, 10),
    ...(DRAFT ? { draft: drafts.length } : {}),
    skills: out.length,
    steps,
    requiredEdges: out.reduce((a, s) => a + s.required.length, 0),
    recommendedEdges: out.reduce((a, s) => a + s.recommended.length, 0),
    verifiedPrereqs,
    mainSkills: out.filter((s) => !s.optional).length,
    withResource: out.filter((s) => s.resource).length,
    withChineseResource: out.filter((s) => s.zhAlt).length,
    withBilingualPath: out.filter(s => s.learningPath).length,
    completeChinesePaths: out.filter(s => s.learningPath?.routes.zh.status === "complete").length,
    freeChinesePaths: out.filter(s => s.learningPath?.routes.zh.freeCovered === s.learningPath?.routes.zh.total).length,
    freeEnglishPaths: out.filter(s => s.learningPath?.routes.en.freeCovered === s.learningPath?.routes.en.total).length,
    completeEnglishPaths: out.filter(s => s.learningPath?.routes.en.status === "complete").length,
    resourcesReviewed: resourceReview.checkedAt,
    withExercise: out.filter((s) => s.exercise).length,
    withGuide: outlines.size,
    card: { w: CARD_W, h: CARD_H, colW: COL_W },
  },
  progressMerges: partition.merged,
  depths: { "1": { name: "Core Foundations", goal: "Explain core concepts, master representations and basic reasoning, and complete small hand calculations or programs." }, "2": { name: "Engineering Practice", goal: "Implement, use, and test methods to build working, verifiable solutions under clear constraints." }, "3": { name: "Specialized Depth", goal: "Derive and analyze mechanisms, compare approaches and assumptions, and reason about complexity, stability, or quality trade-offs." }, "4": { name: "Advanced Theory & Research", goal: "Read papers, write rigorous proofs, or reproduce experiments; investigate assumptions, boundaries, failure modes, and open problems." } },
  routes: src.routes.map((r, i) => ({
    name: partition.routes?.[i]?.name || r.name,
    note: partition.routes?.[i]?.note || r.note,
    // Routes in the original may name a branch; expand it to the skills inside.
    ids: [...new Set(r.ids.map(mapId).filter(Boolean).flatMap((id) => (skillIds.has(id) ? [id] : out.filter((s) => s.id.startsWith(id + ".")).map((s) => s.id))))],
  })),
  lanes,
  overview,
  skills: out,
};

const outlineData = Object.fromEntries([...outlines].sort(([a], [b]) => a.localeCompare(b)).map(([id, o]) => [id, pageOutline(o)]));
fs.mkdirSync(rel("output"), { recursive: true });
fs.writeFileSync(rel("output/skilltree.json"), JSON.stringify(data, null, 1));
fs.writeFileSync(rel("output/outlines.json"), JSON.stringify(outlineData, null, 1));
fs.mkdirSync(rel("src/web"), { recursive: true });
fs.writeFileSync(rel("src/web/data.js"), `// Generated by scripts/build.mjs — do not edit.\nwindow.SKILLTREE = ${JSON.stringify(data)};\n`);
fs.writeFileSync(rel("src/web/outlines.js"), `// Generated by scripts/build.mjs — do not edit. Loaded on first use by guide.js.\nwindow.SKILLTREE_OUTLINES = ${JSON.stringify(outlineData)};\n`);
if (fs.existsSync(rel("data/cs2023.json"))) fs.writeFileSync(rel("src/web/cs2023-data.js"), `// Generated by scripts/build.mjs — do not edit.\nwindow.CS2023_DATA = ${JSON.stringify(readJson(rel("data/cs2023.json")))};\n`);
if (fs.existsSync(rel("data/curriculum-2yr.json"))) fs.writeFileSync(rel("src/web/curriculum-data.js"), `// Generated by scripts/build.mjs — do not edit.\nwindow.CURRICULUM_2YR_DATA = ${JSON.stringify(readJson(rel("data/curriculum-2yr.json")))};\n`);

if (fs.existsSync(rel("data/cs2023.json")) && fs.existsSync(rel("data/curriculum-2yr.json")) && fs.existsSync(rel("data/dsmai-links.json"))) {
  const csData = readJson(rel("data/cs2023.json"));
  const planData = readJson(rel("data/curriculum-2yr.json"));
  const dsmaiLinks = readJson(rel("data/dsmai-links.json"));
  const dsmaiCtx = { window: {} };
  if (fs.existsSync(rel("src/web/dsmai/assets/js/data.js"))) {
    vm.runInNewContext(fs.readFileSync(rel("src/web/dsmai/assets/js/data.js"), "utf8"), dsmaiCtx);
  }
  const dsmaiNodes = dsmaiCtx.window.DSMAI?.nodes || [];

  const labels = { skill: {}, cs2023: {}, plan2yr: {}, dsmai: {} };
  const bySkill = {};
  const byDomain = {};
  for (const l of lanes) byDomain[l.id] = { cs2023KAs: new Set(), plan2yrTopics: new Set(), dsmaiIds: new Set() };
  for (const s of out) {
    labels.skill[s.id] = s.en || s.name;
    bySkill[s.id] = { domainId: s.lane, cs2023: [], plan2yr: [], dsmai: [] };
  }

  const csSkillMap = new Map();
  const csKaByKu = new Map();
  for (const ka of csData.knowledge_areas || []) {
    for (const ku of ka.knowledge_units || []) {
      labels.cs2023[ku.code] = ku.title;
      csKaByKu.set(ku.code, ka.code);
      const sids = (ku.skillIds || []).filter((id) => bySkill[id]);
      csSkillMap.set(ku.code, sids);
      for (const sid of sids) {
        bySkill[sid].cs2023.push(ku.code);
        byDomain[bySkill[sid].domainId]?.cs2023KAs.add(ka.code);
      }
    }
  }

  const planSkillMap = new Map();
  for (const phase of planData.phases || []) {
    for (const t of phase.topics || []) {
      labels.plan2yr[t.id] = `Wk ${t.week} · ${t.title}`;
      const sids = (t.skillIds || []).filter((id) => bySkill[id]);
      planSkillMap.set(t.id, sids);
      for (const sid of sids) {
        bySkill[sid].plan2yr.push(t.id);
        byDomain[bySkill[sid].domainId]?.plan2yrTopics.add(t.id);
      }
    }
  }

  const dsmaiSkillMap = new Map();
  for (const n of dsmaiNodes) labels.dsmai[n.id] = n.label;
  for (const [nid, rawSids] of Object.entries(dsmaiLinks)) {
    const sids = (rawSids || []).filter((id) => bySkill[id]);
    dsmaiSkillMap.set(nid, sids);
    for (const sid of sids) {
      bySkill[sid].dsmai.push(nid);
      byDomain[bySkill[sid].domainId]?.dsmaiIds.add(nid);
    }
  }

  const rankByOverlap = (sourceSids, targetMap) => {
    const src = new Set(sourceSids);
    const scored = [];
    for (const [tid, tSids] of targetMap) {
      let overlap = 0;
      for (const sid of tSids) if (src.has(sid)) overlap++;
      if (overlap > 0) scored.push([tid, overlap]);
    }
    scored.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return scored.map(([tid]) => tid);
  };

  const byCs2023 = {};
  for (const [kuId, sids] of csSkillMap) {
    byCs2023[kuId] = { skillIds: sids, plan2yr: rankByOverlap(sids, planSkillMap), dsmai: rankByOverlap(sids, dsmaiSkillMap) };
  }
  const byPlan = {};
  for (const [tId, sids] of planSkillMap) {
    byPlan[tId] = { skillIds: sids, cs2023: rankByOverlap(sids, csSkillMap), dsmai: rankByOverlap(sids, dsmaiSkillMap) };
  }
  const byDsmai = {};
  for (const [nId, sids] of dsmaiSkillMap) {
    byDsmai[nId] = { skillIds: sids, cs2023: rankByOverlap(sids, csSkillMap), plan2yr: rankByOverlap(sids, planSkillMap) };
  }
  const domainOut = {};
  for (const [dId, v] of Object.entries(byDomain)) {
    domainOut[dId] = { cs2023KAs: [...v.cs2023KAs].sort(), plan2yrTopics: [...v.plan2yrTopics].sort(), dsmaiCount: v.dsmaiIds.size };
  }

  const crosslinks = { labels, bySkill, byCs2023, byPlan, byDsmai, byDomain: domainOut };
  fs.writeFileSync(rel("src/web/crosslinks-data.js"), `// Generated by scripts/build.mjs — do not edit.\nwindow.CROSSLINKS_DATA = ${JSON.stringify(crosslinks)};\n`);
  const linkedSkills = Object.values(bySkill).filter((x) => x.cs2023.length || x.plan2yr.length || x.dsmai.length).length;
  console.log(`crosslinks skills ${linkedSkills}/${out.length} · cs2023 ${Object.keys(byCs2023).length} · plan2yr ${Object.keys(byPlan).length} · dsmai ${Object.keys(byDsmai).length}`);
}

const m = data.meta;
if (DRAFT) console.warn(`DRAFT build: ${drafts.length} gaps would fail a normal build (first: ${drafts[0] || "none"}). Do not publish.`);
console.log(`skills ${m.skills} · steps ${m.steps} · required ${m.requiredEdges} · recommended ${m.recommendedEdges}`);
console.log(`scope (CS2023 / CE2016 / National Std) main ${m.mainSkills} (${ownCore} core in their own right, ${m.mainSkills - ownCore} as required prerequisites) · optional ${m.skills - m.mainSkills}`);
console.log(`prereqs verified ${m.verifiedPrereqs}/${m.skills} · resources ${m.withResource} · Chinese ${m.withChineseResource} · exercises ${m.withExercise} · knowledge maps ${m.withGuide}`);
console.log("first-step skills (no required):", out.filter((s) => !s.required.length).map((s) => `${s.id} ${s.en || s.name}`).join(", "));
for (const l of lanes) console.log(`lane ${l.id} ${l.name}: ${l.count} skills, height ${l.height}`);
