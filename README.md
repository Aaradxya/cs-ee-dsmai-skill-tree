# Unified Compute Map (DSMAI, CS2023 & 2-Yr Plan · English Offline Edition)

> **Credits & Upstream Projects:** This repository (**Unified Compute Map**, `unified-compute-map`) combines and builds on three open curriculum & learning resources:
> - **CS × CE × EE Skill Tree** (upstream base) by [`zeroa234`](https://github.com/zeroa234/cs-math-skill-tree) — Repo: <https://github.com/zeroa234/cs-math-skill-tree> | Live: <https://zeroa234.github.io/cs-math-skill-tree/> (MIT License)
> - **DSMAI (Dependency Structure of Modern AI)** by **Arav Panwar** — Repo: <https://github.com/aravpanwar/dsmai> | Live: <https://dsmai.aravpanwar.com/> (Code: MIT; Data `assets/js/data.js`: CC BY 4.0; Font `Schibsted Grotesk`: SIL OFL 1.1)
> - **ACM/IEEE-CS/AAAI CS2023 (Computer Science Curricula 2023)** by the ACM/IEEE-CS/AAAI Joint Task Force — Portal: <https://csed.acm.org/> | Report DOI: <https://doi.org/10.1145/3664191>
>
> **What this edition adds:**
> - Full English translation of the web UI, skill graph metadata, prerequisite notes, scope/granularity annotations, learning paths/resources, worked exercises, knowledge map outlines, and test suite.
> - **100% CS2023 Knowledge Unit coverage (`232` skills total):** 4 newly added skill cards (`P.1.5`, `V.1.4`, `V.2.5`, `I.2.4`) plus semantic mapping across all 17 Knowledge Areas and 166 Knowledge Units.
> - Offline, searchable **CS2023** checklist tab (`#cs2023`, `src/web/cs2023.js`) covering all 17 Knowledge Areas, 166 Knowledge Units, `CS Core` / `KA Core` / `Non-core` topics, Illustrative Learning Outcomes, and clickable Skill Map links.
> - Compact single-row top bar with centered view tabs (`Overview | Skill Map | DSMAI | CS2023`) and slide-out search.
> - Collapsible overview header (`.ov-head`) and left study-plan sidebar (`#side`) with persisted toggle preferences.
> - Offline-bundled **DSMAI** tab (`src/web/dsmai/`) with external analytics removed so the entire app works locally via `file://` or on GitHub Pages with zero third-party network calls.

---

## Upstream Attribution & Licenses

See [`NOTICE.md`](NOTICE.md) for a consolidated summary of all copyright notices and licenses:

- **Unified Compute Map / Upstream Skill Tree:** MIT License ([`LICENSE`](LICENSE)) — Copyright (c) 2026 `zeroa234` & contributors
- **DSMAI Code:** MIT License ([`src/web/dsmai/LICENSE`](src/web/dsmai/LICENSE)) — Copyright (c) 2026 Arav Panwar
- **DSMAI Data (`src/web/dsmai/assets/js/data.js`):** Creative Commons Attribution 4.0 International (CC BY 4.0)
- **DSMAI Font (`Schibsted Grotesk`):** SIL Open Font License 1.1 ([`src/web/dsmai/assets/fonts/OFL.txt`](src/web/dsmai/assets/fonts/OFL.txt))
- **DSMAI Citation:** [`src/web/dsmai/CITATION.cff`](src/web/dsmai/CITATION.cff)
- **ACM/IEEE-CS/AAAI CS2023:** Computer Science Curricula 2023 (<https://csed.acm.org/>, DOI: <https://doi.org/10.1145/3664191>)

---

## What Is Included

| Component | Summary |
|---|---|
| **Skills** | **232** skills (`228` original + `4` CS2023 additions: `P.1.5`, `V.1.4`, `V.2.5`, `I.2.4`) across CS, CE, EE, Math, and Physics, organized into **15** lanes and **7** prerequisite depth steps |
| **Scope** | **136** core skills (mapped against CS2023, CE2016, and the Chinese National Undergraduate Standard) and **96** electives |
| **Prerequisites** | **323** required edges (unlocking order) and **507** recommended edges, backed by **232/232** verified university course references |
| **Learning Paths** | **232/232** topic-level routes with free/paid/access status and cross-language fallbacks |
| **Exercises** | **232** worked exercises (1 per skill) with collapsible step-by-step solutions |
| **Knowledge Maps** | **232** interactive textbook/course table-of-contents maps (`src/web/outlines.js`) |
| **DSMAI Tab** | Embedded offline AI concept dependency map (`./dsmai/index.html`) lazy-loaded on first click (`#dsmai`) |
| **CS2023 Tab** | Offline searchable checklist (`#cs2023`) covering **17** Knowledge Areas, **166** Knowledge Units, **1,453** topics (`508` CS Core / `560` KA Core / `385` Non-core), and **1,209** Illustrative Learning Outcomes |

---

## Usage (Offline & Local Development)

- **Open offline:** Open `src/web/index.html` directly in any modern browser (`file://` works out of the box—no server required).
- **URL hash routes:**
  - `#overview` — Domain overview
  - `#map` / `#map/<lane>` — Skill tree map
  - `#skill/<id>` — Skill detail panel
  - `#skill/<id>/guide` — Knowledge map dialog
  - `#dsmai` — Embedded DSMAI AI dependency map
  - `#cs2023` — Interactive CS2023 curriculum checklist
- **Progress storage:** Completion state, study goals, collapsible UI preferences, and CS2023 checklist progress are stored locally in `localStorage` and can be exported/imported as JSON.

### Build & Tests

Requires Node.js (with Playwright + Edge/Chromium for browser tests) and Python 3:

```bash
npm install
node scripts/build.mjs
```

Key verification scripts in `tests/`:

- `node tests/outline-sections.mjs`
- `node tests/progress.mjs`
- `node tests/resources.mjs`
- `node tests/guide.mjs`
- `node tests/a11y.mjs`
- `node tests/screenshot.mjs`
- `node --test tests/learning-paths.mjs`
- `python -m unittest tests/prereqs.py tests/learning-path-merge.py`

### GitHub Pages Deployment

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) deploys the entire [`src/web/`](src/web/) directory (including [`src/web/dsmai/`](src/web/dsmai/), `cs2023-data.js`, and `.nojekyll`) directly to GitHub Pages on pushes to `main`.
