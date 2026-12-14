# CS × CE × EE Skill Tree & DSMAI (English Offline Edition)

> **Credits & Upstream Projects:** This repository combines and builds entirely on two upstream open-source projects:
> - **CS × CE × EE Skill Tree** by [`zeroa234`](https://github.com/zeroa234/cs-math-skill-tree) — Repo: <https://github.com/zeroa234/cs-math-skill-tree> | Live: <https://zeroa234.github.io/cs-math-skill-tree/> (MIT License)
> - **DSMAI (Dependency Structure of Modern AI)** by **Arav Panwar** — Repo: <https://github.com/aravpanwar/dsmai> | Live: <https://dsmai.aravpanwar.com/> (Code: MIT; Data `assets/js/data.js`: CC BY 4.0; Font `Schibsted Grotesk`: SIL OFL 1.1)
>
> **What this edition adds:**
> - Full English translation of the web UI, skill graph metadata, prerequisite notes, scope/granularity annotations, learning paths/resources, worked exercises, knowledge map outlines, and test suite.
> - Compact single-row top bar with centered view tabs and slide-out search.
> - Collapsible overview header (`.ov-head`) and left study-plan sidebar (`#side`) with persisted toggle preferences.
> - Offline-bundled **DSMAI** tab (`src/web/dsmai/`) with external analytics removed so the entire app works locally via `file://` or on GitHub Pages with zero third-party network calls.

---

## Upstream Attribution & Licenses

See [`NOTICE.md`](NOTICE.md) for a consolidated summary of all copyright notices and licenses:

- **CS × CE × EE Skill Tree:** MIT License ([`LICENSE`](LICENSE)) — Copyright (c) 2026 `zeroa234`
- **DSMAI Code:** MIT License ([`src/web/dsmai/LICENSE`](src/web/dsmai/LICENSE)) — Copyright (c) 2026 Arav Panwar
- **DSMAI Data (`src/web/dsmai/assets/js/data.js`):** Creative Commons Attribution 4.0 International (CC BY 4.0)
- **DSMAI Font (`Schibsted Grotesk`):** SIL Open Font License 1.1 ([`src/web/dsmai/assets/fonts/OFL.txt`](src/web/dsmai/assets/fonts/OFL.txt))
- **DSMAI Citation:** [`src/web/dsmai/CITATION.cff`](src/web/dsmai/CITATION.cff)

---

## What Is Included

| Component | Summary |
|---|---|
| **Skills** | **228** skills across Computer Science, Computer Engineering, Electrical/Electronic Engineering, Mathematics, and Physics, organized into **15** lanes and **7** prerequisite depth steps |
| **Scope** | **132** core skills (mapped against CS2023, CE2016, and the Chinese National Undergraduate Standard) and **96** electives |
| **Prerequisites** | **319** required edges (unlocking order) and **504** recommended edges, backed by **228/228** verified university course references |
| **Learning Paths** | **228/228** bilingual topic-level routes with free/paid/access status and cross-language fallbacks |
| **Exercises** | **228** worked exercises (1 per skill) with collapsible step-by-step solutions |
| **Knowledge Maps** | **228** interactive textbook/course table-of-contents maps (`src/web/outlines.js`) |
| **DSMAI Tab** | Embedded offline AI concept dependency map (`./dsmai/index.html`) lazy-loaded on first click (`#dsmai`) |

---

## Usage (Offline & Local Development)

- **Open offline:** Open `src/web/index.html` directly in any modern browser (`file://` works out of the box—no server required).
- **URL hash routes:**
  - `#overview` — Domain overview
  - `#map` / `#map/<lane>` — Skill tree map
  - `#skill/<id>` — Skill detail panel
  - `#skill/<id>/guide` — Knowledge map dialog
  - `#dsmai` — Embedded DSMAI AI dependency map
- **Progress storage:** Completion state, study goals, and collapsible UI preferences are stored locally in `localStorage` and can be exported/imported as JSON.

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

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) deploys the entire [`src/web/`](src/web/) directory (including [`src/web/dsmai/`](src/web/dsmai/) and `.nojekyll`) directly to GitHub Pages on pushes to `main`.
