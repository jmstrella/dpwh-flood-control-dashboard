# DPWH Flood Control Anomaly Dashboard: Live Site Build Guide

GitHub setup → build prompts (with anti-hallucination guardrails) → deploy.

---

## 0. What I found in the zip (read this first)

**Contents:** `paper.md` (full EDA paper), `code/eda.py`, `code/figs.py`, `figures/` (17 PNGs).

**Important:**

1. **The zip has NO CSV files.** The map and the interactive charts need the data. Download the **cleaned** file `dpwh_flood_control_cleaned.csv` from the aquiazores repo (https://github.com/aquiazores/dpwh-flood-control-analysis). The raw file is on Kaggle (bwandowando, "DPWH Flood Control Projects"). You need BOTH: the cleaned file (9,698 rows) for scoring, and the raw file `dpwh_flood_control_projects.csv` (9,855 rows) to show the 157 excluded projects on the map. If the AI can't find it, it must STOP, not make up data.
2. `eda.py` reads `dpwh_flood_control_projects__2_.csv`, but the paper's appendix says `dpwh_flood_control_projects.csv`. Same file, different name. Don't let the AI "fix" the scripts. Just rename your file to match when you rerun.
3. `figs.py` needs `df.pkl`, which is created by the last line of `eda.py`. Run `eda.py` first.
4. The paper's region table shows only 10 of 16 regions, and the project-type table shows 7 of the 8 large types. The site must compute the full tables from the CSV (Prompt 2 does this).
5. Figure **file numbers don't match paper figure numbers** (example: `fig06_year_counts.png` is "Figure 4"). The map is in `AGENTS.md` Section 8.

6. **The paper recommends the model but does not run it.** Section 8 specifies the stratified Isolation Forest, the features, the flag explanations, and the map. The actual flag results do not exist yet, so Prompt 3 computes them with a script and the site labels them "prototype scoring". The proposal the paper mentions is not in the zip. If you have it, send it so the dashboard wording can match it.

---

## 1. GitHub setup (step by step)

### 1.1 Create the repo
1. github.com → **New repository**
2. Name: `dpwh-flood-control-eda`
3. **Public** (needed for free GitHub Pages; Vercel works with either)
4. Add a README: **Yes**. Add .gitignore: **None** (we add our own). License: **None** for now (data belongs to its original sources; decide with your team later).
5. Create.

### 1.2 One-time Git setup on your computer
```
git config --global user.name "Your Name"
git config --global user.email "your-github-email@example.com"
```

### 1.3 Clone and set up the folders
```
git clone https://github.com/<your-username>/dpwh-flood-control-eda.git
cd dpwh-flood-control-eda
mkdir paper code scripts docs data
mkdir data/raw
```
Unzip your project zip, then move things like this:

```
dpwh-flood-control-eda/
├─ AGENTS.md              ← from this guide (repo root)
├─ README.md
├─ .gitignore             ← see below
├─ paper/
│  ├─ paper.md
│  └─ figures/            ← all 17 PNGs
├─ code/
│  ├─ eda.py
│  └─ figs.py
├─ scripts/               ← build_data.py (Prompt 2), build_flags.py (Prompt 3)
├─ data/raw/              ← put BOTH CSVs here (NOT committed)
└─ docs/                  ← THE LIVE WEBSITE (web root)
```
Keeping `paper.md` and `figures/` together inside `paper/` keeps the image paths in the paper working.

Create `.gitignore` with:
```
data/raw/
*.pkl
__pycache__/
.venv/
.DS_Store
node_modules/
```

### 1.3b Python setup (for the data and scoring scripts)
```
python -m venv .venv
# Windows: .venv\Scripts\activate     Mac/Linux: source .venv/bin/activate
pip install pandas numpy scikit-learn
```
The AI will pin the exact versions in `requirements.txt`.

### 1.4 First commit
```
git add .
git commit -m "chore: add paper, code, figures, and AGENTS.md"
git push origin main
```

### 1.5 Team workflow (so nobody breaks main)
- **One prompt/phase = one branch.**
```
git checkout main
git pull
git checkout -b feat/phase-3-overview
# ...do the AI work...
git add .
git commit -m "feat: add overview section"
git push -u origin feat/phase-3-overview
```
- On GitHub: **Compare & pull request** → a teammate checks → **Merge** → then locally `git checkout main && git pull`.
- Add teammates: repo **Settings → Collaborators → Add people**.
- Optional: **Settings → Branches → Add rule** for `main` → require a pull request.

### 1.6 The safety habit (most important for AI coding tools)
**Commit BEFORE every new prompt.** If the AI breaks something, you can undo it:
```
git status                  # see what changed
git diff                    # see exactly what the AI edited
git restore <file>          # undo changes to ONE file
git restore .               # undo ALL uncommitted changes
```
Never run `git push --force`. Never commit the CSV files.

---

## 2. How to use the prompts

1. Put `AGENTS.md` in the repo root. If your tool (Antigravity, Kiro, etc.) has a rules/steering feature, put the same text there too. If it doesn't auto-read the file, **paste the Reminder Prompt (Section 3) at the start of every new chat/session.**
2. Run the prompts **in order, one at a time**. Review → test → commit → next.
3. Each prompt is short on purpose (saves credits). The long rules live in `AGENTS.md`.
4. If your tool lets you pick a model, a stronger one is worth it for **Prompt 3 (scoring)** and **Prompt 6 (map)**. The text-heavy phases (7 and 8) work fine on a cheaper one.
5. Anything shown as `[[TODO: …]]` on the site means the AI had no source for it. Send me the info and I'll turn it into a fill-in prompt.

**Design direction:** a working dashboard in an editorial data-report look. The one memorable element is a flood-gauge sensitivity control (the real slider that sets how many projects per type are flagged). Full rules and the "avoid" list are in `AGENTS.md` Section 4b. Prompt 4 makes the AI write a design plan and wait for your "go" before coding. That is where you stop it if anything looks generic.

---

## 3. REMINDER PROMPT (paste at the start of every session)

```text
Before doing anything, read AGENTS.md in the repo root. Key rules:
1. Facts only from paper/paper.md, docs/data/*.json, or AGENTS.md Section 7. Never invent numbers, names, links, citations, URLs, or library functions.
2. Unknown or missing = write [[TODO: what's missing]] on the page and tell me. If the CSV or any data is missing, STOP and ask. Never create sample/fake data.
3. A flag means "statistically unusual for its type", nothing more. Never say or imply any contractor, official, region, or project is corrupt, fraudulent, suspicious, or "ghost". Never claim accuracy, precision, or recall (no labels exist) and never match flags to news cases. The model and its features are fixed by AGENTS.md Section 7b. Do not tune them.
4. Do ONLY the phase I give you. Touch only the files listed. Edit, don't rewrite. No new libraries, no bonus features.
5. Never modify paper/, code/, or paper/figures/.
6. When done, reply with: files changed, how to check it, every number you added + its source, and anything you had to guess (should be "none").
7. UI must follow AGENTS.md Section 4b (editorial data-report look, no generic AI-style design: no identical card grids, no gradients, no eyebrow labels).
8. If unsure about anything, STOP and ask me instead of guessing.
Reply "Understood" and wait for my phase prompt.
```

---

## 4. BUILD PROMPTS

Order: 1 scaffold → 2 summary data → 3 scoring (the flags) → 4 design plan + controls → 5 flagged list + detail → 6 map → 7 sanity check, contractors, method → 8 EDA, figures, references → 9 QA. Commit after each.

### Prompt 1: Scaffold + plan (no features yet)

```text
Read AGENTS.md and paper/paper.md (skim all sections, read Section 8 closely).

Task: set up the empty site skeleton and give me a plan. Do NOT build features yet.

1. Create inside docs/ (empty or minimal placeholders only): index.html, assets/styles.css, assets/app.js, assets/state.js, assets/config.js (containing only SHOW_CONTRACTOR = true), assets/figures/ (copy all PNGs from paper/figures/; do not modify the originals), data/ (empty for now).
2. index.html: valid HTML5 skeleton, <html lang="en">, viewport meta, title "DPWH Flood Control Anomaly Dashboard (2018–2025)", relative links to styles.css and the scripts, and empty <section> placeholders with ids: dashboard, sanity, contractors, method, eda, figures, references. Nothing else.
3. Write a plan (max 20 lines): the sections, which paper sections feed each, which JSON each reads, and how shared state (sensitivity, filters, selected project) flows between the controls, map, flagged list, and detail panel.
4. Confirm in one line whether data/raw/dpwh_flood_control_cleaned.csv and data/raw/dpwh_flood_control_projects.csv exist. If not, say so. Do not create them.

Follow AGENTS.md Section 2.
```

### Prompt 2: Summary data (EDA numbers)

```text
Read AGENTS.md (Sections 1, 2, 7) and paper/paper.md Sections 3-6.

Task: create scripts/build_data.py that reads data/raw/dpwh_flood_control_cleaned.csv (pandas) and writes docs/data/summary.json. If the CSV does not exist, STOP and tell me. Never create fake data.

Rules:
- Use the real column names (TypeOfWork, Region, ApprovedBudgetForContract, ContractCost, CostVariancePct, ProjectDurationDays, FundingYear, MainIsland, Contractor, ...). Do not rename or clean anything beyond what the CSV has. Do NOT normalize contractor names here.
- "Extreme" = CostVariancePct < -10 or > 5.
- Print a VERIFY table at the end comparing computed values with AGENTS.md Section 7. If ANY value differs, exit with an error and show the diff. Do NOT change expected values and do NOT adjust the data to match.

Expected: rows 9,698; total ContractCost 541.6 (billion, 1 decimal); bands 769 / 1,766 / 6,173 / 756 / 234; extreme 235; Flood Mitigation Structure 6,253; ten minor types total 78; funding-year counts 7/3/34/576/3,280/3,419/2,344/35; Luzon 6,575; Region III 1,617; 16 regions, 84 provinces, 2,409 contractor strings; top 15 contractors by value 13.6%; top 10 10.3%.

summary.json (all computed, nothing typed by hand): kpis (rows, totalValueBillion, pctBelowABC, pctExactABC, pctAboveABC, extremeCount); bands; typeStats for every type (n, medianCost, medianDays, meanVarPct, stdVarPct, medianCostPerDay) plus a pooled "Other (10 minor types)" row; yearStats; regionStats for ALL 16 regions (n, shareOfProjects, totalValueBillion, meanVarPct, medianVarPct, exactPct, overPct, extremeCount, extremeRatePct); islandStats; topContractorsByCount (top 10, raw strings); concentration (curve downsampled to about 100 points, top10/top15/top1% shares, contractors needed for 50% of value); varianceHistogram (0.25-point bins from -10 to +8, wider 5-point bins below -10, counts only).

Create requirements.txt (pandas, with the version you tested). Do not create projects.json here. Follow AGENTS.md Section 2. Paste the VERIFY output and the file size.
```

### Prompt 3: Scoring pipeline (this creates the flags)

```text
Read AGENTS.md (Sections 1, 2, 7, 7b) and paper/paper.md Section 8 and Appendices B and C.

Task: create scripts/build_flags.py that scores every project using exactly the model plan in AGENTS.md Section 7b. Inputs: data/raw/dpwh_flood_control_cleaned.csv and data/raw/dpwh_flood_control_projects.csv. If either is missing, STOP and tell me. Never create fake data or fake scores.

1. Features per project: cost_ratio = ContractCost / ApprovedBudgetForContract; log_cost = ln(ContractCost); log_duration = ln(ProjectDurationDays); cpd = ContractCost / ProjectDurationDays; cpd_rel = cpd / (median cpd of the project's TypeOfWork). First count rows with ProjectDurationDays <= 0 and any NaN or infinite feature value, and print the counts. If any exist, STOP and ask me. Do not clip, drop, or fill them silently.
2. One sklearn IsolationForest per TypeOfWork for the 8 types with n >= 100, and one pooled model for the 10 minor types ("Other (10 minor types)", lowConfidence = true). Model inputs: cost_ratio, log_cost, log_duration, cpd_rel only. n_estimators=300, random_state=42, contamination="auto". Fit and score within each stratum only. Run it once.
3. Per project store scorePctInType: the percentile rank (0-100, 1 decimal) of its anomaly score within its stratum, higher = more unusual. The browser flags a project when scorePctInType >= 100 - t, where t is the sensitivity (1 to 3 percent, default 2.4). The score is not a probability.
4. Also compute and store per project: costRatioPctInType (percentile of cost_ratio within its type; lower = deeper under-bid), cpdRel, durationPctInType, costPctInType, abcStandard (true if ApprovedBudgetForContract is exactly 49000000 or 96500000).
5. Contractor: store contractorRaw as given and contractor as a list after standardizing: strip "FORMERLY ..." annotations and split "/" joint ventures into separate names. Do not use contractor for scoring.
6. Do NOT tune the model, thresholds, or features toward any expected flag count or news report. Do not report accuracy, precision, or recall (no labels exist). Do not install or use shap.

Outputs in docs/data/:
- projects.json: columnar arrays with dictionary-encoded strings. Fields: ProjectId, lat, lon (5 decimals), region, province, municipality, island, type, fundingYear, abc, cost, cvPct (2 decimals), durationDays, costRatio, cpdRel, scorePctInType, costRatioPctInType, durationPctInType, costPctInType, abcStandard, lowConfidence, contractor, contractorRaw. Target under 3 MB; report the actual size.
- excluded.json: the 157 raw rows where pd.to_numeric(ApprovedBudgetForContract, errors="coerce") is NaN (same rule as paper Appendix B), with ProjectId, lat, lon, region, province, type, and reason ("Clustered" or "MYCA", from the text prefix). If lat/lon are missing in the raw file, say so and still write counts.
- model_card.json: all parameters, library versions, features used, strata names and sizes, the seed, run date, and the sentence "Prototype scoring following paper Section 8; not reported in the paper; no ground-truth labels exist."
- Add a "flags" block to docs/data/summary.json (keep all other keys): per-type and per-region flag counts and shares at t = 1, 2.4, and 3, and the overlap with the paper's extreme definition at t = 2.4 (flagged and extreme, flagged only, extreme only).

VERIFY (exit with an error and show the diff on any mismatch; never change expected values): total 9,698; strata sizes 6,253 / 737 / 731 / 664 / 628 / 224 / 214 / 169 / Other 78; excluded 157 (129 Clustered, 28 MYCA). Then run the script twice and confirm projects.json is identical both times (print a hash of each).

Update requirements.txt with scikit-learn, numpy, pandas at the versions you actually installed. Follow AGENTS.md Section 2.
```

### Prompt 4: Design plan, then shell + sensitivity control

```text
Read AGENTS.md (Sections 2, 3, 4, 4b, 7b). Use docs/data/*.json.

STEP A (design plan, no code yet): in 20 lines or fewer, write the plan: named hex palette, the two typefaces and roles, and the desktop and mobile layout as ASCII wireframes (left rail with gauge and filters, center map, right detail panel, list below). Compare it against the "Avoid" list in AGENTS.md 4b. If any part looks like the generic default, change it and tell me what you changed. Then STOP and wait for my "go".

STEP B (after my "go"): build the shell and the controls in docs/ (edit the Prompt 1 files).
1. CSS variables for the tokens in AGENTS.md 4b, light and dark theme (prefers-color-scheme plus a toggle; remember the choice in localStorage inside try/catch).
2. Header: wordmark text and plain text nav (Dashboard, Sanity check, Contractors, Method, EDA findings, Figures, References). Footer: data sources (Kaggle bwandowando; aquiazores 2026) and [[TODO: GitHub repo link]], authors/course/adviser as [[TODO]].
3. assets/state.js: one shared store: sensitivity (default 2.4), filters (island, region, province, type, fundingYear, abcStandardOnly, includeLowConfidence = true), selectedProjectId. It loads projects.json, summary.json, and model_card.json once. flagged = scorePctInType >= 100 - sensitivity. Plain JS, no libraries, simple subscribe/notify.
4. #dashboard top: title, one sentence with live numbers ("[N] of 9,698 projects are flagged at [t]% per project type"), and the permanent caveat from AGENTS.md Section 3. A line stating this is prototype scoring following paper Section 8.
5. Controls rail: the flood-gauge sensitivity control. It must be a real <input type="range"> (min 1, max 3, step 0.1) styled as a vertical ruler, with ticks at 1, 2, 2.4 (label: "paper's extreme share"), and 3, and a blue water level that follows the value. Keyboard accessible with aria-valuetext. Then filters: island, region, province (depends on region), project type, funding year, "ABC at a standard value only", "Include low-confidence pooled types", and a Reset button.
6. Leave the map, list, and detail panel as empty placeholders.

After building: screenshot (if you can) at 360px and 1280px in both themes, critique against 4b, remove one decorative element, and tell me what you removed. Follow AGENTS.md Section 2.
```

### Prompt 5: Flagged list + detail panel

```text
Read AGENTS.md (Sections 2, 3, 4b, 7b). Use the shared store in assets/state.js. Fill the list and the detail panel inside #dashboard only.

1. Flagged list (below the map area): a table of projects where flagged = true after all filters. Columns: Project ID, Project type, Region, Province, Funding year, Cost ratio (ContractCost / ABC, 3 decimals), Cost per day vs type median (x, 1 decimal), Score percentile in type. Sortable by every column (default: score percentile, high to low). 25 rows per page with simple paging. Text tags "low confidence" (pooled type) and "standard ABC" where they apply. Empty state: "No projects are flagged with these filters. Try raising the sensitivity or clearing a filter." Selecting a row (click or keyboard) sets selectedProjectId.
2. Detail panel: opens for the selected project. Facts: Project ID, region, province, municipality, project type, funding year, ABC, contract cost, cost variance %, duration in days. If SHOW_CONTRACTOR is true: "Contractor (as listed in the data)" with a note that names are not entity-resolved. Then "How this project compares with other [type] projects", built ONLY from fixed templates and the computed fields:
   - "Cost ratio is [costRatio] ([costRatioPctInType]th percentile for this type; lower means a deeper under-bid)."
   - "Cost per day is [cpdRel]x the median for this type."
   - "Duration of [durationDays] days is at the [durationPctInType]th percentile for this type."
   - "Contract cost is at the [costPctInType]th percentile for this type."
   - If abcStandard: "The ABC is one of the standard values (PHP 49M or 96.5M), so the bid discount is measured from a common ceiling."
   - If lowConfidence: "This project's type is one of 10 minor types pooled for scoring (78 projects), so the flag has low confidence."
   Mark with a text tag any percentile below 5 or above 95. Do not write any other sentence about the project. Show the caveat from AGENTS.md Section 3 inside the panel.
3. "Export flagged list" button: client-side CSV of the currently filtered flagged projects with the same columns plus the sensitivity used. Contractor column only if SHOW_CONTRACTOR.
4. Ordinal formatting (1st, 2nd, 3rd, 11th...) and number formatting must be correct; pesos with thousands separators.

Spot-check three projects against projects.json and tell me which ones. Follow AGENTS.md Section 2.
```

### Prompt 6: Map

```text
Read AGENTS.md (Sections 2, 3, 4b, 7b) and paper Appendix A. Leaflet 1.9.4 + Leaflet.markercluster 1.5.3 from jsDelivr, pinned. Use the shared store. Fill the map inside #dashboard only.

1. Basemap: CARTO Positron in light mode and Dark Matter in dark mode, switching with the theme. Attribution "© OpenStreetMap contributors © CARTO". Initial view fitted to the Philippines.
2. Layers: (a) all scored projects as small faint circle markers on a canvas renderer (Neutral #a0aec0, low opacity), toggle "Show all scored projects" (default on); (b) flagged projects after filters as larger markers in Flag red #c53030, clustered with markercluster (cluster label = number of flagged projects); low-confidence flagged projects get a dashed ring; (c) the 157 projects in excluded.json as hollow gray rings, toggle "Show 157 projects without a project-level ABC (not scored)" (default off); their popup says "No ABC available. Not scored (clustered contract or MYCA)."
3. Behavior: changing sensitivity or any filter updates the flagged layer in under 200 ms. Clicking a marker sets selectedProjectId. Selecting a row in the list highlights the marker and flies the map to it. Hover tooltip: Project ID and project type only. Never show contractor names on the map.
4. Legend (plain white box, 1px border, 4px radius) and a one-line note that Luzon is dense (paper Appendix A). The caveat from AGENTS.md Section 3 under the map.
5. Touch works at 360px, map height is usable, and everything is reachable by keyboard through the list.

Test combinations of sensitivity and filters, and tell me what you checked, including the console. Follow AGENTS.md Section 2.
```

### Prompt 7: Sanity check, contractors, method

```text
Read AGENTS.md (Sections 2, 3, 7b) and paper/paper.md Sections 8 and 9. Use summary.json (flags block), projects.json, model_card.json. Fill #sanity, #contractors, #method.

#sanity ("Do the flags make sense?"):
- Flag rate by region next to each region's share of all projects, at the current sensitivity (Chart.js 4.4.1 pinned, with a data-table fallback). Copy the paper's point: Regions V and IX are expected to be over-represented, and the flags should not simply be a proxy for region.
- Flags by project type, with this plain note: "Flags are ranked within each type, so every type gets about the same flag rate by design. This chart shows the design, not a finding."
- Overlap with the paper's "extreme" definition at 2.4% (three numbers from summary.json).
- A plain statement: "There are no ground-truth labels, so accuracy, precision, and recall cannot be computed."
- [[TODO: team comparison of top flags with publicly reported cases]] as a visible placeholder. Do not fill it in.

#contractors ("Contractor ranking, post hoc"):
- Hidden with a one-line note if SHOW_CONTRACTOR is false.
- Table from standardized contractor names: projects in the dataset, flagged at the current sensitivity, share flagged. A control for minimum projects (default 10). Sortable.
- Caveats on the page: contractor is not a model input; names are not entity-resolved; joint-venture projects count once for each partner; small counts are unstable; this is not evidence of wrongdoing.

#method ("How the flags are made"):
- Cleaning summary (9,855 to 9,698; 157 excluded and why), the feature table from paper Section 8.1 (core, context only, use with care, dropped, not used), strata and sizes from model_card.json, model settings, how the sensitivity slider decides flags, how explanations are computed, the standard-ABC rule, and the limitations list from paper Section 9. A short "what this dashboard is not" list.

Follow AGENTS.md Section 2. List every number you used and its source.
```

### Prompt 8: EDA findings, figures, references

```text
Read AGENTS.md and paper/paper.md Sections 3-7 and 10, plus the figure captions. Use summary.json. Fill #eda, #figures, #references.

1. #eda: (a) the 8 key findings from Section 7 as short numbered paragraphs (the numbers are real: they follow the paper's order), same wording and numbers; (b) a histogram of cost variance from varianceHistogram (log y-axis, extreme tail in Flag red, one direct label); (c) charts from summary.json: projects by type, by funding year, by region, and median cost per day by type, each with a plain caption and the paper's one-sentence conclusion; (d) a sortable region table (all 16 regions from regionStats) with the paper's caution about small regions. No boxed cards. Style Chart.js per AGENTS.md 4b.
2. #figures: all 17 figures from docs/assets/figures/ in paper order, each on a white plate with its paper figure number (map in AGENTS.md Section 8), caption exactly as written, and the paper's "What it answers / Conclusion / Implication" text in a <details> block. Click to enlarge using <dialog>. Lazy-load. Alt text from the caption.
3. #references: ONLY the 6 references in paper Section 10, as written, with the links given.

If any figure or caption is missing, list it and stop. Follow AGENTS.md Section 2.
```

### Prompt 9: QA, README, deploy check

```text
Read AGENTS.md Section 6. Do NOT add features or sections.

1. Test every control: sensitivity at 1, 2.4, and 3; each filter and combinations; list sorting and paging; row selection; map click and fly-to; export; theme toggle; the three excluded-projects toggles; SHOW_CONTRACTOR true and false. At 360px, 768px, 1280px, both themes. Fix only real bugs and list each fix.
2. No console errors, no 404s, all paths relative (the site must work from /dpwh-flood-control-eda/).
3. Accessibility: heading order, contrast, focus outlines, keyboard use of the gauge, list, and dialog, alt text.
4. Performance: JSON loaded once, filter updates fast. Report page weight and the load time of the JSON files.
5. README.md: title, 3-line description, live link [[TODO: live URL]], repo structure, how to regenerate the data (build_data.py then build_flags.py), data sources and credit, the "flags are statistical, not findings of wrongdoing" disclaimer, team [[TODO]].
6. Design check against the "Avoid" list in AGENTS.md 4b. List anything generic and fix only those items.
7. List every remaining [[TODO]] on the site and in the README.

Follow AGENTS.md Section 2. Report exactly what you ran.
```

---

## 5. Safety-net prompts

### Truth audit (run before you submit or publish)

```text
Read AGENTS.md Sections 3, 7, 7b and paper/paper.md. Do NOT change any file. Audit docs/, scripts/, and README.md.

1. List EVERY number, percentage, peso amount, and named entity shown on the site (including text built from JSON at runtime). For each give the source (paper section, JSON field, or script output) and mark MATCH / MISMATCH / NO SOURCE. Mark model results as "computed, not in paper".
2. Check scripts/build_flags.py against AGENTS.md 7b: same features, strata, seed, no forbidden inputs (Region, contractor, coordinates, year, IDs), no tuning.
3. Flag any claim of accuracy, precision, recall, or "detected" cases; any link between a flag and a news case; any wording that implies wrongdoing or motive; any explanation sentence that is not one of the fixed templates; any trend statement that ignores right-censoring.
4. Flag any link, library, or reference not in the paper or AGENTS.md.
Output a table. Fix nothing yet.
```

### When the AI breaks something or goes off-script

```text
Stop. Do not rewrite or regenerate any file. Run git status and git diff and tell me exactly which files and lines you changed, and which of those I did not ask for. Then propose the smallest fix as a diff and wait for my approval.
```
(You can also just run `git restore .` to undo everything since your last commit.)

---

## 6. Deploy (pick one)

### Option A: Vercel (auto-redeploys on every push to `main`)
1. vercel.com → **Add New → Project** → import `dpwh-flood-control-eda` from GitHub.
2. **Root Directory:** `docs`. **Framework Preset:** Other. Build command: leave empty. Output directory: leave empty (or `.`).
3. **Deploy.** You get a `*.vercel.app` link.

### Option B: GitHub Pages
1. Repo **Settings → Pages**.
2. Source: **Deploy from a branch** → Branch: `main` → Folder: `/docs` → **Save**.
3. After a minute the site is live at `https://<your-username>.github.io/dpwh-flood-control-eda/`.
4. This is why all paths must be relative. A path starting with `/` breaks on this URL.

After deploying: open the live link on your phone, test the map, then fill in the live URL in `README.md`.

---

## 7. Quick order of work (checklist)

- [ ] Create repo, clone, set up folders and Python, commit (Section 1)
- [ ] Put BOTH CSVs in `data/raw/` (not committed)
- [ ] Prompt 1, then commit
- [ ] Prompt 2: VERIFY table matches, then commit
- [ ] Prompt 3: VERIFY table matches, two runs give the same hash, then commit
- [ ] Prompt 4: approve the design plan ("go"), then commit
- [ ] Prompt 5, then commit
- [ ] Prompt 6, then commit
- [ ] Prompt 7, then commit
- [ ] Prompt 8, then commit
- [ ] Prompt 9, then Truth audit, then commit, then deploy
- [ ] Team decisions before publishing: show contractor names or not (`SHOW_CONTRACTOR`), who does the comparison with public reports
