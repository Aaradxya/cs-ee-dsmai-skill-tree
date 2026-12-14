# CS × CE × EE Skill Tree & DSMAI (English Offline Edition)

An offline-ready, English-language interactive curriculum and dependency map combining two open-source learning projects in one static web application (`src/web/index.html`):

1. **CS × CE × EE Skill Tree** (Overview & Skill Map tabs) — originally created by [`zeroa234`](https://github.com/zeroa234/cs-math-skill-tree) ([live upstream](https://zeroa234.github.io/cs-math-skill-tree/)), translated into English with collapsible overview header and sidebar controls.
2. **DSMAI — Dependency Structure of Modern AI** (DSMAI tab) — created by **Arav Panwar** ([repository](https://github.com/aravpanwar/dsmai), [live site](https://dsmai.aravpanwar.com/)), bundled offline under [`src/web/dsmai/`](src/web/dsmai/) with external analytics removed.

---

## Upstream Credits & Attribution

### 1. CS × CE × EE Skill Tree
- **Author:** `zeroa234`
- **Upstream Repository:** <https://github.com/zeroa234/cs-math-skill-tree>
- **Upstream Live Site:** <https://zeroa234.github.io/cs-math-skill-tree/>
- **License:** MIT ([`LICENSE`](LICENSE))
- **Changes in this edition:** Full English translation of the web UI, skill graph metadata, prerequisite notes, scope/granularity annotations, learning paths/resources, worked exercises, knowledge map outlines, and test suite, plus collapsible `.ov-head` and `#side` peek toggles.

### 2. DSMAI (Dependency Structure of Modern AI)
- **Author:** Arav Panwar
- **Upstream Repository:** <https://github.com/aravpanwar/dsmai>
- **Upstream Live Site:** <https://dsmai.aravpanwar.com/>
- **Licenses:**
  - **Code:** MIT ([`src/web/dsmai/LICENSE`](src/web/dsmai/LICENSE))
  - **Concept & dependency data (`src/web/dsmai/assets/js/data.js`):** CC BY 4.0
  - **Font (`Schibsted Grotesk`):** SIL Open Font License 1.1 ([`src/web/dsmai/assets/fonts/OFL.txt`](src/web/dsmai/assets/fonts/OFL.txt))
- **Citation:** See [`src/web/dsmai/CITATION.cff`](src/web/dsmai/CITATION.cff)
- **Changes in this edition:** Bundled static assets offline in [`src/web/dsmai/`](src/web/dsmai/) and removed the external GoatCounter analytics script so the app makes zero third-party network calls.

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
| **DSMAI Tab** | Embedded offline AI concept dependency map (`./dsmai/index.html?embed`) lazy-loaded on first click (`#dsmai`) |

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

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) deploys the entire [`src/web/`](src/web/) directory (including [`src/web/dsmai/`](src/web/dsmai/)) directly to GitHub Pages on pushes to `main`.
