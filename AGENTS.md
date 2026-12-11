# AGENTS.md: Rules for any AI coding assistant working in this repo
 
Project: the live **interactive anomaly-detection dashboard** for **"Exploratory Data Analysis of DPWH Flood Control Projects in the Philippines (2018–2025)"**, a data science course project. The dashboard lists and maps the projects flagged as statistically unusual by the stratified Isolation Forest plan in paper Section 8, explains each flag, and is backed by the paper's EDA. The paper is `paper/paper.md`. Read it before doing anything.
 
---
 
## 1. Source of truth (in this order)
 
1. `paper/paper.md`: the written findings. If the site and paper disagree, the paper wins.
2. `docs/data/summary.json`, `projects.json`, `excluded.json`, `model_card.json`: generated ONLY by `scripts/build_data.py` and `scripts/build_flags.py` from the CSVs. Never hand-edit them. Flag results are NEW computed outputs: the paper recommends the model (Section 8) but does not report results from it.
3. Section 7 below ("Locked facts"): numbers copied from the paper for quick checking.
 
Nothing else counts as a source. Not your memory, not "typical" values, not what sounds plausible.
 
## 2. Anti-hallucination rules (non-negotiable)
 
1. **Never invent** a number, percentage, name, date, quote, link, URL, citation, library function, or file. If it is not in a source above, it does not go on the site.
2. **Unknown = visible placeholder.** Write `[[TODO: what is missing]]` in the page and tell me in your reply. Never fill the gap with a guess.
3. **Every number on the site must be traceable**: either read from `summary.json` / `projects.json` at runtime, or listed in Section 7. When you finish a task, list each number you added and where it came from.
4. **Do not round, "tidy up", or recompute** paper numbers by hand. Copy them exactly. If a new number is needed, compute it in `scripts/build_data.py` from the CSV, never in your head.
5. **If data is missing** (CSV not present, column not found, count doesn't match Section 7), STOP and tell me. Do not generate fake or sample data, even "temporarily".
6. **Only the 6 references in the paper's Section 10 may be cited.** Do not add sources, statistics from the news, or outside context.
7. **Do not guess APIs.** If you are not sure a library function exists in the pinned version, check the library's documentation or the downloaded file first. Do not add `integrity=` (SRI) hashes unless you computed them from the actual file.
8. **Do not claim something works unless you ran it.** "Should work" is not acceptable. Say exactly what you ran and what you saw.
9. If a request in a prompt conflicts with these rules, follow these rules and tell me.
10. **Model rules.** The model is exactly the plan in the Model spec (Section 7). Do not change features, strata, or parameters, and do not tune anything toward an expected result. Run it once as specified.
11. **No invented performance.** There are no ground-truth labels, so never report or imply accuracy, precision, recall, detection rate, or "caught X cases".
12. **Flag text = fixed templates + computed numbers.** Explanation sentences are built from the computed fields with fixed templates. Never write free-form reasons for individual projects and never guess motives or causes.
13. **No linking to news or cases.** Never state or hint that a flagged project matches a reported case, scandal, or allegation. Comparing flags with public reports is a manual task for the team.
14. If a model output looks odd (zero flags, NaN, a stratum with no variance), STOP and report it. Do not patch it.
 
## 3. Content and ethics rules
 
- A flag means **statistically unusual compared with projects of the same type**, nothing more. Say "flagged for review" or "statistically unusual". Every view that lists or maps flags shows this caveat: "Flags are statistical, not findings of wrongdoing. There are no ground-truth labels. A flag can come from a data-entry error, a scope reduction, a very aggressive bid, or ordinary variation."
- This is **descriptive statistics, not an investigation.** Never write or imply that any contractor, official, region, or project is corrupt, fraudulent, a "ghost project", or guilty of anything. Words to avoid: corrupt, fraud, scam, crooked, ghost, thief, overpriced, irregular, improper, suspicious (as a conclusion).
- Use the paper's wording: "statistically unusual", "extreme cost variance", "deep under-bid", "needs verification".
- A "extreme" project (variance < −10% or > +5%) can be a data-entry error, scope reduction, or aggressive bid. Always say so near any list or map of them.
- The dataset covers **completed projects only**, has **no scope data** (length/area/volume), and has **no ground-truth labels**. These limits must stay visible on the site.
- Contractor is **never a model feature** (paper Section 8.1). It may appear only (a) in a project's detail panel and (b) in the post-hoc contractor ranking, always with the caveat that names are not entity-resolved and joint ventures are split. Never on map markers or tooltips. One switch, `SHOW_CONTRACTOR` in `docs/assets/config.js`, hides contractor names everywhere (default true; the team decides before publishing).
- Do **not** compare directly with press claims about "15 contractors / ₱100B". The paper explains why that comparison is not appropriate.
- Authors, adviser, course name, school: **[[TODO]]** until I provide them. Do not make up names.
 
## 4. Tech rules
 
- **Static site, no build step.** Plain HTML, CSS, and JavaScript (ES modules are fine). Web root is `docs/`.
- Allowed libraries (pinned, loaded from jsDelivr, nothing else without asking me): Leaflet 1.9.4, Leaflet.markercluster 1.5.3, Chart.js 4.4.1. MapLibre GL JS is allowed only after the map evaluation in the map redesign prompt and my approval.
- All paths **relative** (`assets/app.js`, never `/assets/app.js`), because the site may be served from a sub-path on GitHub Pages.
- No external images. The only external requests allowed besides the pinned libraries: Google Fonts (Poppins, weights 400, 500, and 600 only, with a real fallback stack) and map tiles from CARTO (Positron for light, Dark Matter for dark) with the required attribution "© OpenStreetMap contributors © CARTO".
- No localStorage dependence for anything important (theme preference is OK, wrapped in try/catch).
- Light and dark mode, responsive down to 360 px width, keyboard accessible, `alt` text on every image, no text smaller than 14 px.
- Data processing lives in `scripts/build_data.py` (summaries) and `scripts/build_flags.py` (Isolation Forest scoring, Python + scikit-learn). **Scoring is offline.** The browser only reads JSON and applies the sensitivity threshold. Never fit or score a model in the browser.
- **Do not modify** `paper/`, `code/`, or `paper/figures/` unless I explicitly say so. Copy figures into `docs/assets/figures/` instead.
 
## 4b. Design direction (the site must NOT look like generic AI output)
 
**Concept:** a working dashboard in the calm, editorial look of a civic data-journalism piece or survey sheet. It is NOT a SaaS landing page. One memorable element: the **flood-gauge sensitivity control**, a vertical ruler (1% to 3%) whose blue "water level" rises and falls as you set how many projects per type are flagged. The gauge is the real control, so its visual structure carries information.
 
**Layout (desktop):** the map is the product. A floating pill navigation sits at the top center over the page (public destinations: Map, Findings, Method, About, plus the theme toggle; all research content stays reachable inside them, with technical detail in collapsed `<details>`). The #dashboard section is a full-viewport map. The sensitivity control and filters float in a compact, collapsible panel on the left (extra filters collapsed under "More filters"), the project detail panel floats on the right when a project is selected, the legend is a collapsed chip, and the flagged list lives in a drawer. Floating panels never overlap each other or the nav. After the map, a single reading column holds Findings, Method, and About. On mobile the panels become bottom sheets and the nav stays one compact row.
 
**Palette (named):** Ink `#13222C` (text) · Paper `#F4F6F6` (background) · Plate `#FFFFFF` (behind paper figures) · Water `#2b6cb0` (gauge, links, unflagged projects) · Teal `#2c7a7b` · Under-bid `#c05621` · Flag `#c53030` (flagged projects only) · Neutral `#a0aec0` (borders, secondary text, not-scored rings). Selected project = Ink `#13222C` ring. Not scored (157 excluded) = hollow gray ring. Low-confidence pooled type = dashed ring. Dark mode: deep navy `#0E1A22` background, `#14232E` surfaces, same data colors lightened only as needed for contrast.
 
**Type:** Poppins everywhere (navigation, headings, body, labels, buttons, panels, popups, chart text). Weights 400, 500, 600 only. Scale: body 15px, supporting text 14px (never below 14px), panel titles 15px, section titles 22px, page title at most 28px. Sentence case. Line length about 60 characters. Right-align numeric columns.
 
**Structure:** controls sit on the page under thin rules, tables are plain (thin rules, right-aligned numerals), charts have a plain caption. **Soft corners: 12px on floating map panels, 8px on inputs, buttons, and other containers. One subtle shadow level on floating map overlays only (filters, detail, controls). No other shadows, no gradients, no glass blur, no glow, no emoji, no decorative icons (functional icons only).**
 
**Avoid (the tells of an AI-generated page):**
- A grid of identical rounded cards with the same shadow
- ALL-CAPS tracked "eyebrow" labels above headings
- Numbered markers (01 / 02 / 03), except the 8 findings and the figure numbers, which are real sequences from the paper
- One accent-colored or italic word inside a headline
- Meta strings joined with middle dots (A · B · C); "WORD — fragment" labels; "→" added to links and buttons
- Fade/slide-up on every section; hover-lift on cards
- Warm cream + terracotta; near-black + neon accent; purple/blue gradient washes
- Any font other than Poppins, and any weight above 600
- Marketing copy: "Unlock insights", "Dive in", "Explore the data", "Powerful", "Seamless"
- Red used for anything except flags (red must keep its meaning)
 
**Motion:** only responses to a person's action: smooth scrolling to a clicked section, the gauge level moving, the map flying to a selected project, the detail panel opening. No scroll-triggered or page-load effects. Respect `prefers-reduced-motion`.
 
**Copy:** plain and specific. Headings say what the section shows ("Flagged projects at 2.4% per type"), not slogans. Buttons say what happens ("Export flagged list"). All facts still come from the paper or the generated JSON (Section 2 rules apply to copy too).
 
**Design review (required before and after building):** before coding, write the design plan (tokens + ASCII wireframe) and check it against the Avoid list. After building, take screenshots if your environment can, critique against this section, and remove one decorative element.
 
## 4c. Map experience (locked)
 
- The map is the product. Every project with valid coordinates is a visible marker, flagged and unflagged. Never show only flagged projects.
- Valid coordinates = finite lat/lon inside lat 4 to 22, lon 116 to 128. The paper says all 9,698 points are inside the Philippines. If the count differs, report it. Never fix, guess, or jitter coordinates.
- Flag status comes only from `scorePctInType >= 100 - sensitivity` (default 2.4). Never classify a project as flagged with any other frontend condition.
- Flagged projects are never hidden inside a cluster: a cluster containing flags shows a red ring and the flagged count.
- No "project status" filter or field: the dataset has completed projects only. Show "Completed" with the completion date and nothing else as status.
- Selecting a project flies the map to it and opens the detail panel. Closing the panel keeps the current view. Reset view returns to the whole Philippines.
- Detail panel copy for a flagged project: "Flagged by the anomaly detection method: statistically unusual for its project type. This is an analytical finding that warrants further examination, not proof of wrongdoing." Reasons come only from the fixed templates (Section 2, rule 12).
- Contractor appears only inside the detail panel's collapsed secondary details (and only if `SHOW_CONTRACTOR` is true), never on markers or tooltips.
- Basemap: CARTO (Positron light, Dark Matter dark) with attribution "© OpenStreetMap contributors © CARTO". No paid API, API key, or new provider without asking me.
 
## 5. Workflow rules (these also save credits)
 
- Do **one phase at a time**, only what the prompt asks. No extra features, no "bonus" sections, no redesigns.
- **Plan first** (5–10 lines), then code. For anything with more than 3 files, wait for my "go".
- **Edit, don't rewrite.** Change only the lines needed. Never regenerate a whole file that already works.
- Don't touch files the prompt didn't list. If you think another file must change, ask first.
- Don't re-read the whole paper every time. Read only the sections relevant to the current task.
- After each task, reply with: (1) files created/changed, (2) how to run/check it, (3) numbers added + sources, (4) anything you could not do or had to guess (must be "none" if you followed Section 2).
- Commit-sized work: finish one phase so it can be committed with a clear message.
 
## 6. Definition of done (every phase)
 
- Opens with no console errors or 404s (check the browser console).
- Light and dark mode both readable.
- Every number matches Section 7 or the generated JSON.
- No `[[TODO]]` hidden or removed; all are visible and reported to me.
- Works from a sub-path (relative URLs).
 
---
 
## 7. Locked facts (copied from `paper/paper.md`)
 
**Dataset**
- Raw file: 9,855 rows, 22 columns. Analysis table: **9,698 rows**, 25 columns (22 raw + 3 derived: `CostVariance`, `CostVariancePct`, `ProjectDurationDays`).
- 157 rows (1.6%) removed because they have no project-level ABC: 129 "Clustered with Contract ID …" + 28 "MYCA with Project ID …".
- Total contract value in analysis table: **₱541.6 billion**.
- 16 regions · 84 provinces · 1,197 municipalities (621 rows "Unknown") · 199 district engineering offices · 18 project types · 2,409 contractor name strings.
- Project start dates: February 2018 to March 2025. Completed projects only.
- Source: Kaggle "DPWH Flood Control Projects" (bwandowando); cleaned derivative from aquiazores (2026).
- ABC = Approved Budget for the Contract. MYCA = multi-year contracting authority.
- Cost variance % = (ContractCost − ABC) / ABC × 100. Negative = below the ABC.
 
**Cost variance**
- Median ≈ 0% · mean −1.47% · std 6.13 · min −97.52% · max +7.72%.
- Bands: above ABC **769 (7.9%)** · exactly at ABC **1,766 (18.2%)** · 0 to −3% below **6,173 (63.7%)** · −3% to −10% below **756 (7.8%)** · more than 10% below **234 (2.4%)**.
- Below the ABC overall: 73.9%.
- Extreme (< −10% or > +5%): **235 projects (2.4%)** = 234 below + 1 above. By region: Region V 60 (7.7% of its projects), Region IV-B 33 (6.7%), Region IV-A 26, Region IX 17 (12.9%, highest rate), Region X 15.
- Most extreme: −97.5% (₱2.94M contract vs ₱118.7M ABC), flagged in the paper as "worth verifying as a possible entry error".
 
**Cost and duration**
- Contract cost: median ₱49.0M · mean ₱55.8M · min ₱1.15M · max ₱289.5M.
- Duration: median 228 days · mean 246.8 · middle 50% = 161–299 days · max 2,012 days · 71 projects > 730 days · 20 projects > 1,000 days.
- ABC is standardized: exactly ₱49M for 797 projects, exactly ₱96.5M for 678; about 19% of ABCs fall between ₱48M and ₱50M.
 
**Distribution**
- Project types: Construction of Flood Mitigation Structure **6,253 (64.5%)** · Slope Protection 737 · Revetment 731 · Drainage Structure 664 · Rehabilitation of Flood Control Structure 628 · Dike 224 · Rehabilitation of Drainage Structure 214 · Flood Mitigation Facility 169. The other 10 types total **78**.
- Funding year counts: 2018: 7 · 2019: 3 · 2020: 34 · 2021: 576 · 2022: 3,280 · 2023: 3,419 · 2024: 2,344 · 2025: 35. Years 2022–2024 = 9,043 projects (93%).
- Island groups: Luzon 6,575 (67.8%) · Visayas 1,628 · Mindanao 1,495.
- Regions: Region III 1,617 (16.7%; ₱98.0B = 18.1% of value) · NCR 1,057 · Region I 843 · Region IV-A 813 · Region V 782 · Region IX 132 (smallest).
- Top provinces: Metro Manila 1,057 · Bulacan 668 · Cebu 414 · Isabela 337 · Pangasinan 305.
 
**Contractors (descriptive only)**
- Most projects: Legacy Construction 113 · QM Builders 88 · Alpha & Omega 84 · St. Timothy 83 · Sunwest 67.
- 1,165 contractor names (48%) have a single project; 1,574 (65%) have two or fewer; 1,313 contracts (13.5%) are joint ventures.
- Share of total contract value: top 10 = **10.3%** · top 15 = **13.6%** · top 1% (24 firms) = **18.8%** · 138 contractors account for half · no single contractor above about 1.5%.
- Names are not entity-resolved (aliases, "formerly …", joint ventures), so these figures are approximate.
 
**Cost per day, median by type**
- Drainage ≈ ₱60k · Rehab of drainage ≈ ₱74k · Flood Mitigation Structure ≈ ₱217k · Revetment ≈ ₱234k · Slope Protection ≈ ₱269k · Dikes and facilities ≈ ₱289–306k.
 
**Tests and correlations**
- Kruskal–Wallis on cost variance: Region H = 658.8 · project type (8 largest) H = 210.6 · funding year (2021–2024) H = 49.6 · island group H = 26.8. Type vs cost H = 1,068; type vs duration H = 230.
- Spearman: log cost–log duration +0.39 · log cost–contractor count +0.26 · log cost–cost variance % +0.25 · log duration–funding year −0.32 · latitude–longitude −0.77 · cost variance vs everything else |ρ| < 0.07.
- Year trend (2021→2024): mean variance −3.15%, −1.91%, −1.26%, −0.74%; median duration 286 → 187 days. Affected by right-censoring; do not present as proof that procurement improved.
 
**Paper's four headline findings:** (1) awards cluster at/just below the ABC; (2) the anomaly signal is a thin left tail of deep under-bids; (3) heavy imbalance (one type = 64.5% of rows, 93% of projects in 2022–2024); (4) cost per day differs about fivefold across project types, so stratify before comparing.
 
## 7b. Model spec (locked, from paper Section 8; do not deviate without asking)
 
- **Algorithm:** Isolation Forest, one model per `TypeOfWork` for the 8 types with at least 100 projects (6,253 / 737 / 731 / 664 / 628 / 224 / 214 / 169). The 10 minor types (78 projects) are pooled as "Other (10 minor types)" and marked **low confidence**.
- **Core features:** cost ratio (`ContractCost / ApprovedBudgetForContract`), log cost, log duration, and cost-per-day divided by the median cost-per-day of the project's type.
- **Context only (never model inputs):** Region, Province, Municipality, island, coordinates, funding year. Used for filters and for explanation text.
- **Never features:** contractor identity, `ContractorCount`, `FundingYear` (use with care, so off), identifiers, free text, `CostVariance` in pesos.
- **Flag rate:** the paper suggests about 1–3% (its 2.4% extreme share is the reference). The dashboard ranks projects by anomaly score within their type and flags the top t%, with t adjustable from 1 to 3 and a default of 2.4. The score is **not a probability**.
- **ABC standard-value flag:** ABC exactly ₱49,000,000 or ₱96,500,000 (the two spikes in paper Section 5).
- **Explanations:** per-feature percentile rank within the project's type, plus "×" the type median for cost-per-day (the proposal's "3.2× the median for this type" format). SHAP is optional and off by default.
- **157 excluded rows** (129 clustered + 28 MYCA): not scored, shown on the map as "no ABC available".
- **Contractor names:** standardize (strip "FORMERLY…", split "/" joint ventures) before any ranking. Ranking is post hoc only.
- **Evaluation without labels:** show how flags spread across types and regions against project share (Regions V and IX are expected to be over-represented). Because flags are ranked within each type, every type gets about the same flag rate by design. Say so on the site. Never report accuracy, precision, or recall.
- **Not in the paper:** the actual flag results. They are computed by `scripts/build_flags.py` and labeled on the site as "prototype scoring following paper Section 8".
 
## 8. Figure map (file name → paper figure number)
 
| File in `paper/figures/` | Paper figure |
|---|---|
| fig01_cost_dist.png | Figure 1: contract cost distribution |
| fig02_duration_dist.png | Figure 2: duration distribution |
| fig03_variance_dist.png | Figure 3: cost variance distribution |
| fig06_year_counts.png | Figure 4: projects by funding year |
| fig04_type_counts.png | Figure 5: projects by project type |
| fig05_region_counts.png | Figure 6: projects by region |
| fig07_contractors.png | Figure 7: contractor activity |
| fig09_corr.png | Figure 8: Spearman correlation heatmap |
| fig12_cost_vs_duration.png | Figure 9: cost vs duration |
| fig11_variance_by_region.png | Figure 10: mean/median variance by region |
| fig14_status_by_region.png | Figure 11: under/exact/over ABC by region |
| fig10_variance_by_type.png | Figure 12: variance by project type |
| fig17_cpd_by_type.png | Figure 13: cost per day by type |
| fig13_year_trend.png | Figure 14: year trend |
| fig08_concentration.png | Figure 15: contractor concentration |
| fig15_extreme_by_region.png | Figure 16: extreme projects by region |
| fig16_coords.png | Figure A1: project coordinates |
 
Captions and the "What it answers / Conclusion / Implication" text for each figure come from `paper/paper.md`. Copy them, don't rewrite them.
 