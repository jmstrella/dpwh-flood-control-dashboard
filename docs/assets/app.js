import { SHOW_CONTRACTOR, CARTO_API_KEY } from "./config.js";
import {
  initStore,
  subscribe,
  setSensitivity,
  setFilter,
  resetFilters,
  selectProject,
  getSnapshot,
} from "./state.js";

const THEME_KEY = "dpwh-theme";
const PAGE_SIZE = 25;
const CAVEAT_TEXT =
  "Flags are statistical, not findings of wrongdoing. There are no ground-truth labels. A flag can come from a data-entry error, a scope reduction, a very aggressive bid, or ordinary variation.";

const listState = {
  sortKey: "scorePctInType",
  sortDir: "desc",
  page: 1,
  lastSignature: "",
};

const PH_BOUNDS = [
  [117.0, 5.7],
  [126.7, 20.6],
];
const CARTO_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

const mapState = {
  map: null,
  styleReady: false,
  tileTheme: null,
  hoverPopup: null,
  excludedPopup: null,
  clusterMarkers: new Map(),
  clusterSyncScheduled: false,
  spiderMarkers: [],
  spiderCoordKey: null,
  projectById: new Map(),
  coordGroups: new Map(),
  validBounds: null,
  invalidCoordCount: 0,
  baseLayersBuilt: false,
  lastClusterSignature: "",
  lastSelectedId: null,
  showExcluded: false,
  controlsCollapsed: false,
  lastTriggerEl: null,
};

const sanityState = {
  regionChart: null,
  typeChart: null,
  lastKey: "",
  overlapRendered: false,
};

const contractorState = {
  minProjects: 10,
  sortKey: "sharePct",
  sortDir: "desc",
  page: 1,
  shellBuilt: false,
  lastKey: "",
};

const methodState = {
  rendered: false,
};

const edaState = {
  charts: {},
  lastTheme: "",
  sortKey: "n",
  sortDir: "desc",
};

const figuresState = {
  rendered: false,
};

const PAPER_FIGURES = [
  {
    file: "fig01_cost_dist.png",
    caption: "Figure 1. Distribution of contract cost.",
    answers: "What it answers (Q3): how large contracts typically are and how evenly they are spread.",
    conclusion: "Conclusion: the typical project is ₱49.0M (mean ₱55.8M), and the right skew (1.33) is mild: the largest contract (₱289.5M) is only about six times the median, so cost outliers are few (132 projects, 1.4%). The log panel shows a left shoulder of small projects and sharp spikes instead of a smooth curve, which means budgets are set at standard amounts.",
    implication: "Implication: cost should be log-transformed before modeling, and raw-peso comparisons would be dominated by the few large contracts.",
  },
  {
    file: "fig02_duration_dist.png",
    caption: "Figure 2. Distribution of project duration.",
    answers: "What it answers (Q3): how long projects take and whether durations are consistent.",
    conclusion: "Conclusion: most projects finish in a narrow band (middle 50%: 161–299 days; median 228), but the tail is extreme. The 99th percentile is 692 days while the maximum is 2,012, so duration is far more skewed than cost (2.55 vs 1.33). Only 71 projects exceed 730 days and 20 exceed 1,000, so these are rare cases worth review, although some may be legitimate multi-year works.",
    implication: "Implication: duration needs a log transform, and long-duration projects should be flagged against peers of the same type rather than against a single national cutoff.",
  },
  {
    file: "fig03_variance_dist.png",
    caption: "Figure 3. Distribution of cost variance (%).",
    answers: "What it answers (Q2): how close contracts are awarded to their approved budget (ABC).",
    conclusion: "Conclusion: the distribution is a spike at zero with a one-sided left tail. About 82% of projects fall between 0% and −3% (including 18.2% exactly at the ABC), only 7.9% are above the ABC, and just 234 projects (2.4%) are more than 10% below it. Because the ABC acts as a ceiling, overruns are almost absent (max +7.7%), so any anomaly in this variable can only be a deep under-bid. The mean (−1.47%) is misleading since it is pulled down by the tail while the median is about 0%.",
    implication: "Implication: use medians, percentiles and ratios instead of means, and expect an anomaly model to focus on the left tail.",
  },
  {
    file: "fig06_year_counts.png",
    caption: "Figure 4. Number of projects by funding year.",
    answers: "What it answers (Q1): whether the years are evenly represented.",
    conclusion: "Conclusion: they are not. 2022–2024 hold 93% of projects (9,043 of 9,698) and 2021 adds another 6%, whereas 2018–2020 and 2025 have only 3–35 projects each.",
    implication: "Implication: year-by-year trends are reliable only for 2021–2024, and early or late years should be reported as too small to interpret.",
  },
  {
    file: "fig04_type_counts.png",
    caption: "Figure 5. Number of projects by project type.",
    answers: "What it answers (Q1, Q6): whether every project type has enough data for its own model.",
    conclusion: "Conclusion: one type (Flood Mitigation Structure) accounts for 64.5% of rows, eight types have at least 100 projects, and the other ten together have only 78.",
    implication: "Implication: a single pooled model would mostly describe one type, so stratified models are justified for the eight large types, and the small types should be pooled as \"Other\" and treated as low-confidence.",
  },
  {
    file: "fig05_region_counts.png",
    caption: "Figure 6. Number of projects by region.",
    answers: "What it answers (Q1): where flood-control projects are concentrated.",
    conclusion: "Conclusion: Region III is the largest (1,617 projects, 16.7% of the total and 18.1% of contract value), followed by NCR (1,057), and Luzon holds 67.8% of all projects. Region IX is the smallest with 132 projects.",
    implication: "Implication: regional rates for small regions, such as Region IX's 12.9% extreme-variance share, rest on few projects and should be read cautiously, and the map dashboard will be much denser in Luzon.",
  },
  {
    file: "fig07_contractors.png",
    caption: "Figure 7. Contractor activity: top contractors and distribution of projects per contractor.",
    answers: "What it answers (Q5): whether work is spread across many contractors or held by a few.",
    conclusion: "Conclusion: the left panel shows that even the most active contractor handles only 113 projects (1.2% of the total). The right panel shows a long tail: 48% of the 2,409 contractor names have a single project and 65% have two or fewer.",
    implication: "Implication: contractor-level anomaly models are not feasible because there is too little data per contractor, so contractor should be used for post-hoc ranking and filtering only. Name variants and joint ventures also mean that these counts are approximate.",
  },
  {
    file: "fig09_corr.png",
    caption: "Figure 8. Spearman correlation heatmap.",
    answers: "What it answers (Q3, Q6): which variables move together and which carry independent information.",
    conclusion: "Conclusion: the only moderate relationships are cost with duration (ρ = 0.39), cost with contractor count (0.26, larger contracts are more often joint ventures) and cost with cost variance (0.25, small contracts account for the deep under-bids). Cost variance has |ρ| < 0.07 with location, year and duration, and the strong latitude–longitude value (−0.77) only reflects the shape of the archipelago.",
    implication: "Implication: no pair is strong enough to cause redundancy, so cost, duration and variance each add information, but cost variance cannot be predicted from simple attributes, which is why an unsupervised multivariate method is needed.",
  },
  {
    file: "fig12_cost_vs_duration.png",
    caption: "Figure 9. Contract cost vs duration (random sample of 4,000 projects, log axes, coloured by cost variance).",
    answers: "What it answers (Q3): whether bigger contracts reliably take longer.",
    conclusion: "Conclusion: only loosely. The cloud is wide and diffuse (ρ = 0.39), so projects of similar duration can differ in cost by an order of magnitude. The deep under-bids (dark points) are mostly lower-cost projects: the 235 extreme projects have a median cost of ₱29.4M against ₱49.0M overall, with ordinary durations (242 vs 228 days).",
    implication: "Implication: neither cost nor duration alone identifies unusual projects, so a ratio such as cost-per-day, compared within project type, is the more suitable feature.",
  },
  {
    file: "fig11_variance_by_region.png",
    caption: "Figure 10. Mean and median cost variance by region.",
    answers: "What it answers (Q4): whether regions differ in how far contracts fall below the ABC.",
    conclusion: "Conclusion: the gap between the bars (mean) and the dots (median) is the key. Region V has the lowest mean (−4.45%) but a median of 0%, so its result comes from a few extreme under-bids, not from a shift of typical projects. NCR is different: its mean (−1.76%) and median (−1.53%) are both negative, so the whole region is awarded below the ABC.",
    implication: "Implication: region is the strongest factor for cost variance (Kruskal–Wallis H = 659), but the regional differences are mainly in tails and award practices, so mean comparisons alone would mislead.",
  },
  {
    file: "fig14_status_by_region.png",
    caption: "Figure 11. Share of projects under, exactly at, or over the ABC by region.",
    answers: "What it answers (Q2, Q4): how award patterns differ across regions.",
    conclusion: "Conclusion: the mix varies a lot: exact-ABC awards range from 0.8% (Region IV-B) to 48% (Region XI), and over-ABC awards from 0.3% (Region XI) to 24.8% (CAR). Such large differences are unlikely to come from project characteristics alone and point to regional differences in bidding behavior, ABC-setting or reporting.",
    implication: "Implication: region should be used as context when explaining a flag, and the figure is descriptive only, not evidence of misconduct.",
  },
  {
    file: "fig10_variance_by_type.png",
    caption: "Figure 12. Cost variance by project type (boxplots).",
    answers: "What it answers (Q4): whether some project types are awarded further from the ABC than others.",
    conclusion: "Conclusion: the medians of all types are near 0%, so the typical project is similar everywhere, but the spread differs. Rehabilitation (std 7.7% and 5.7%), drainage (6.9%) and flood-mitigation structures (6.5%) have wider tails than revetment (3.3%), slope protection (3.7%) and dike (3.9%).",
    implication: "Implication: an anomaly threshold on cost variance should be type-specific, since the same deviation from the ABC is more unusual for a revetment (std 3.3%) than for rehabilitation work (std 7.7%).",
  },
  {
    file: "fig17_cpd_by_type.png",
    caption: "Figure 13. Cost per day by project type (log scale).",
    answers: "What it answers (Q3, Q6): whether projects of different types can be compared on cost and duration without adjustment.",
    conclusion: "Conclusion: they cannot. Median cost-per-day is about ₱60k for drainage and ₱74k for drainage rehabilitation, versus about ₱217k for flood-mitigation structures, ₱234k for revetments, ₱269k for slope protection and ₱289–306k for dikes and facilities.",
    implication: "Implication: this is the strongest evidence for stratified modeling, because a pooled model would flag many ordinary drainage projects as \"cheap\" only because of their type.",
  },
  {
    file: "fig13_year_trend.png",
    caption: "Figure 14. Mean cost variance and median duration by funding year (2021–2024).",
    answers: "What it answers (Q4): whether awards or project durations changed over time.",
    conclusion: "Conclusion: awards moved closer to the ABC (mean variance from −3.15% to −0.74%) and median duration fell from 286 to 187 days. However, the data include only completed projects, so recent cohorts are biased toward short projects, and the 2021 mean is dominated by a few extreme under-bids.",
    implication: "Implication: the figure does not show that procurement improved, and the trend should be reported as suggestive and affected by right-censoring.",
  },
  {
    file: "fig08_concentration.png",
    caption: "Figure 15. Concentration of contract value among contractors.",
    answers: "What it answers (Q5): how unequally contract value is shared.",
    conclusion: "Conclusion: the curve sits clearly above the diagonal (equal sharing), so value is concentrated: the top 1% of contractors (24 firms) hold 18.8% of total value and 138 contractors (about 6%) account for half of it. Still, no single firm holds more than about 1.5%, and the top 15 hold 13.6%.",
    implication: "Implication: concentration exists but is moderate in this dataset, and it cannot be compared directly with the press claims about 15 contractors because the ranking basis differs and contractor names (aliases, joint ventures) are not entity-resolved.",
  },
  {
    file: "fig15_extreme_by_region.png",
    caption: "Figure 16. Extreme cost-variance projects (< −10% or > +5%) by region.",
    answers: "What it answers (Q2): where the unusual under-bids occur.",
    conclusion: "Conclusion: they cluster geographically: Region V has the most (60, or 7.7% of its projects) while Region IX has the highest rate (17 projects, 12.9%), followed by Region IV-B (6.7%). Flood Mitigation Structure is slightly over-represented among them (74.5% vs 64.5% of all projects).",
    implication: "Implication: these regions are the natural first places to check for data-entry issues or scope reductions, and an anomaly model that flags them is plausible, but it should show that flags are not simply a proxy for region.",
  },
  {
    file: "fig16_coords.png",
    caption: "Figure A1. Project coordinates.",
    answers: "What it answers (Section 4.5, Deployment): whether the coordinates are usable for the map.",
    conclusion: "Conclusion: all 9,698 points fall within the Philippines and trace the main island groups, with dense clusters around Metro Manila and Central Luzon.",
    implication: "Implication: no geocoding is needed, but the dashboard needs marker clustering or zoom levels to avoid overplotting in Luzon.",
  },
];

function getSystemDark() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function readStoredTheme() {
  try {
    const val = window.localStorage.getItem(THEME_KEY);
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage unavailability; preference stays in memory for this session.
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById("theme-toggle");
  if (btn) {
    const isDark = theme === "dark";
    btn.setAttribute("aria-pressed", String(isDark));
    btn.textContent = isDark ? "Light mode" : "Dark mode";
  }
  updateMapTheme();
  const snap = getSnapshot();
  if (snap.loaded) {
    sanityState.lastKey = "";
    renderSanity(snap);
    edaState.lastTheme = "";
    renderEdaCharts(snap);
  }
}

function setupThemeToggle() {
  const initial = readStoredTheme() || (getSystemDark() ? "dark" : "light");
  applyTheme(initial);

  const btn = document.getElementById("theme-toggle");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    writeStoredTheme(next);
  });
}

function populateSelect(select, values, allLabel) {
  const current = select.value;
  select.innerHTML = "";
  const allOpt = document.createElement("option");
  allOpt.value = "";
  allOpt.textContent = allLabel;
  select.appendChild(allOpt);

  for (const val of values) {
    const opt = document.createElement("option");
    opt.value = String(val);
    opt.textContent = String(val);
    select.appendChild(opt);
  }

  if (values.map(String).includes(current)) {
    select.value = current;
  }
}

function renderGauge(sensitivity, flaggedCount) {
  const slider = document.getElementById("sensitivity-slider");
  const readout = document.getElementById("sensitivity-readout");
  const water = document.getElementById("gauge-water");
  const pctText = `${sensitivity.toFixed(1)}%`;

  if (slider) {
    slider.value = String(sensitivity);
    slider.setAttribute("aria-valuenow", String(sensitivity));
    slider.setAttribute(
      "aria-valuetext",
      `${sensitivity.toFixed(1)} percent per project type, ${flaggedCount.toLocaleString()} projects flagged`
    );
  }
  if (readout) {
    readout.textContent = pctText;
  }
  if (water) {
    const fillPct = ((sensitivity - 1) / 2) * 100;
    water.style.height = `${Math.max(0, Math.min(100, fillPct))}%`;
  }
}

function hasActiveFilters(filters) {
  return Boolean(
    (filters.showMode && filters.showMode !== "all") ||
      filters.region ||
      filters.type ||
      filters.fundingYear !== "" ||
      filters.abcStandardOnly ||
      !filters.includeLowConfidence
  );
}

function renderSummary(snapshot) {
  const el = document.getElementById("showing-count");
  if (!el) return;
  if (snapshot.error) {
    el.textContent = `Load error: ${snapshot.error}`;
    return;
  }
  if (!snapshot.loaded) {
    el.textContent = "Loading projects…";
    return;
  }
  const shown = snapshot.visibleProjects.length.toLocaleString("en-US");
  const total = snapshot.totalCount.toLocaleString("en-US");
  el.textContent = `Showing ${shown} of ${total} projects`;
}

function syncFiltersUI(snapshot) {
  const { options, filters } = snapshot;

  const regionEl = document.getElementById("filter-region");
  const typeEl = document.getElementById("filter-type");
  const yearEl = document.getElementById("filter-year");
  const abcEl = document.getElementById("filter-abc-standard");
  const lowConfEl = document.getElementById("filter-low-confidence");

  if (regionEl && regionEl.options.length <= 1 && options.regions.length) {
    populateSelect(regionEl, options.regions, "All regions");
  }
  if (typeEl && typeEl.options.length <= 1 && options.types.length) {
    populateSelect(typeEl, options.types, "All project types");
  }
  if (yearEl && yearEl.options.length <= 1 && options.years.length) {
    populateSelect(yearEl, options.years, "All years");
  }

  if (regionEl) regionEl.value = filters.region;
  if (typeEl) typeEl.value = filters.type;
  if (yearEl) yearEl.value = filters.fundingYear;
  if (abcEl) abcEl.checked = filters.abcStandardOnly;
  if (lowConfEl) lowConfEl.checked = filters.includeLowConfidence;

  for (const btn of document.querySelectorAll("[data-show-mode]")) {
    const active = btn.dataset.showMode === filters.showMode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

function setDrawerOpen(open) {
  const drawer = document.getElementById("flagged-drawer");
  const btn = document.getElementById("flagged-drawer-btn");
  if (!drawer || !btn) return;
  drawer.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
  if (open) {
    drawer.focus({ preventScroll: true });
  }
}

function setMobileFiltersOpen(open) {
  const rail = document.getElementById("controls-rail");
  const btn = document.getElementById("mobile-filters-btn");
  if (!rail || !btn) return;
  rail.classList.toggle("is-mobile-open", open);
  btn.setAttribute("aria-expanded", String(open));
}

function closeDetailPanel() {
  const trigger = mapState.lastTriggerEl;
  mapState.lastTriggerEl = null;
  selectProject(null);
  if (
    trigger &&
    trigger.isConnected &&
    trigger.offsetParent !== null &&
    typeof trigger.focus === "function"
  ) {
    trigger.focus({ preventScroll: true });
  } else {
    const fallback =
      document.getElementById("flagged-drawer-btn") || document.getElementById("map-canvas");
    if (fallback && typeof fallback.focus === "function") {
      fallback.focus({ preventScroll: true });
    }
  }
}

function bindControls() {
  const slider = document.getElementById("sensitivity-slider");
  if (slider) {
    slider.addEventListener("input", (e) => setSensitivity(e.target.value));
    slider.addEventListener("change", (e) => setSensitivity(e.target.value));
  }

  for (const btn of document.querySelectorAll("[data-show-mode]")) {
    btn.addEventListener("click", () => {
      setFilter("showMode", btn.dataset.showMode);
    });
  }

  const bindSelect = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", (e) => setFilter(key, e.target.value));
  };
  bindSelect("filter-region", "region");
  bindSelect("filter-type", "type");
  bindSelect("filter-year", "fundingYear");

  const abcEl = document.getElementById("filter-abc-standard");
  if (abcEl) {
    abcEl.addEventListener("change", (e) => setFilter("abcStandardOnly", e.target.checked));
  }

  const lowConfEl = document.getElementById("filter-low-confidence");
  if (lowConfEl) {
    lowConfEl.addEventListener("change", (e) => setFilter("includeLowConfidence", e.target.checked));
  }

  const resetBtn = document.getElementById("filter-reset");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => resetFilters());
  }

  const collapseBtn = document.getElementById("collapse-filters-btn");
  const rail = document.getElementById("controls-rail");
  if (collapseBtn && rail) {
    collapseBtn.addEventListener("click", () => {
      if (window.innerWidth < 768) {
        setMobileFiltersOpen(false);
        return;
      }
      mapState.controlsCollapsed = !mapState.controlsCollapsed;
      rail.classList.toggle("is-collapsed", mapState.controlsCollapsed);
      collapseBtn.setAttribute("aria-expanded", String(!mapState.controlsCollapsed));
      collapseBtn.textContent = mapState.controlsCollapsed ? "Show" : "Hide";
    });
  }

  const mobileFiltersBtn = document.getElementById("mobile-filters-btn");
  if (mobileFiltersBtn && rail) {
    mobileFiltersBtn.addEventListener("click", () => {
      const next = !rail.classList.contains("is-mobile-open");
      setMobileFiltersOpen(next);
    });
  }

  const drawerBtn = document.getElementById("flagged-drawer-btn");
  const drawerClose = document.getElementById("flagged-drawer-close");
  if (drawerBtn) {
    drawerBtn.addEventListener("click", () => {
      const drawer = document.getElementById("flagged-drawer");
      setDrawerOpen(drawer ? drawer.hidden : true);
    });
  }
  if (drawerClose) {
    drawerClose.addEventListener("click", () => {
      setDrawerOpen(false);
      drawerBtn?.focus({ preventScroll: true });
    });
  }

  const caveatBtn = document.getElementById("caveat-more-btn");
  const caveatDlg = document.getElementById("caveat-dialog");
  const caveatClose = document.getElementById("caveat-dialog-close");
  if (caveatBtn && caveatDlg) {
    caveatBtn.addEventListener("click", () => {
      if (typeof caveatDlg.showModal === "function") caveatDlg.showModal();
      else caveatDlg.setAttribute("open", "");
    });
  }
  if (caveatDlg && caveatClose) {
    caveatClose.addEventListener("click", () => caveatDlg.close());
    caveatDlg.addEventListener("click", (e) => {
      if (e.target === caveatDlg) caveatDlg.close();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const detailPanel = document.getElementById("detail-panel");
    const drawer = document.getElementById("flagged-drawer");
    if (detailPanel && !detailPanel.hidden) {
      closeDetailPanel();
      return;
    }
    if (drawer && !drawer.hidden) {
      setDrawerOpen(false);
      drawerBtn?.focus({ preventScroll: true });
      return;
    }
    if (rail && rail.classList.contains("is-mobile-open")) {
      setMobileFiltersOpen(false);
      mobileFiltersBtn?.focus({ preventScroll: true });
      return;
    }
    if (mapState.spiderMarkers.length) {
      clearSpiderfy();
    }
  });
}

function formatOrdinal(value) {
  if (Number.isInteger(value)) {
    const abs = Math.abs(value);
    const mod100 = abs % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
    const mod10 = abs % 10;
    if (mod10 === 1) return `${value}st`;
    if (mod10 === 2) return `${value}nd`;
    if (mod10 === 3) return `${value}rd`;
    return `${value}th`;
  }
  return `${value.toFixed(1)}th`;
}

function formatPesos(amount) {
  return `₱${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSignedPct(value) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function makeTag(text, variant = "") {
  const span = document.createElement("span");
  span.className = variant ? `tag tag-${variant}` : "tag";
  span.textContent = text;
  return span;
}

function sortFlagged(rows, key, dir) {
  const factor = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    let cmp = 0;
    if (typeof av === "number" && typeof bv === "number") {
      cmp = av - bv;
    } else {
      cmp = String(av).localeCompare(String(bv));
    }
    if (cmp !== 0) return cmp * factor;
    return a.ProjectId.localeCompare(b.ProjectId);
  });
}

function csvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportFlaggedCsv(snapshot) {
  const sorted = sortFlagged(snapshot.flaggedProjects, listState.sortKey, listState.sortDir);
  if (!sorted.length) return;
  const t = snapshot.sensitivity.toFixed(1);

  const headers = [
    "Project ID",
    "Project type",
    "Region",
    "Province",
    "Funding year",
    "Cost ratio",
    "Cost per day vs type median (x)",
    "Score percentile in type",
    "Sensitivity (%)",
  ];
  if (SHOW_CONTRACTOR) {
    headers.push("Contractor (as listed)");
  }

  const lines = [headers.map(csvCell).join(",")];
  for (const p of sorted) {
    const row = [
      p.ProjectId,
      p.type,
      p.region,
      p.province,
      p.fundingYear,
      p.costRatio.toFixed(3),
      p.cpdRel.toFixed(1),
      p.scorePctInType.toFixed(1),
      t,
    ];
    if (SHOW_CONTRACTOR) {
      row.push(p.contractorRaw);
    }
    lines.push(row.map(csvCell).join(","));
  }

  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `dpwh_flagged_projects_${t}pct.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function renderFlaggedList(snapshot) {
  const container = document.getElementById("flagged-list");
  if (!container) return;

  if (snapshot.error) {
    container.innerHTML = "";
    return;
  }
  if (!snapshot.loaded) {
    container.innerHTML = `<p class="placeholder-note">Loading flagged projects…</p>`;
    return;
  }

  const signature = JSON.stringify({
    s: snapshot.sensitivity,
    f: snapshot.filters,
  });
  if (signature !== listState.lastSignature) {
    listState.lastSignature = signature;
    listState.page = 1;
  }

  const sorted = sortFlagged(snapshot.flaggedProjects, listState.sortKey, listState.sortDir);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (listState.page > totalPages) listState.page = totalPages;

  container.innerHTML = "";

  const header = document.createElement("div");
  header.className = "list-header";
  const heading = document.createElement("h2");
  heading.textContent = `Flagged projects at ${snapshot.sensitivity.toFixed(1)}% per type (${sorted.length.toLocaleString("en-US")})`;
  header.appendChild(heading);

  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.id = "export-flagged-btn";
  exportBtn.className = "btn-secondary";
  exportBtn.textContent = "Export flagged list";
  exportBtn.disabled = sorted.length === 0;
  exportBtn.addEventListener("click", () => exportFlaggedCsv(getSnapshot()));
  header.appendChild(exportBtn);
  container.appendChild(header);

  if (sorted.length === 0) {
    const empty = document.createElement("p");
    empty.className = "list-empty";
    empty.textContent =
      "No projects are flagged with these filters. Try raising the sensitivity or clearing a filter.";
    container.appendChild(empty);
    return;
  }

  const columns = [
    { key: "ProjectId", label: "Project ID", numeric: false, defaultDir: "asc" },
    { key: "type", label: "Project type", numeric: false, defaultDir: "asc" },
    { key: "region", label: "Region", numeric: false, defaultDir: "asc" },
    { key: "province", label: "Province", numeric: false, defaultDir: "asc" },
    { key: "fundingYear", label: "Funding year", numeric: true, defaultDir: "desc" },
    { key: "costRatio", label: "Cost ratio", numeric: true, defaultDir: "asc" },
    { key: "cpdRel", label: "Cost per day vs type median", numeric: true, defaultDir: "desc" },
    { key: "scorePctInType", label: "Score percentile in type", numeric: true, defaultDir: "desc" },
  ];

  const scrollWrap = document.createElement("div");
  scrollWrap.className = "table-scroll";

  const table = document.createElement("table");
  table.className = "flagged-table";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const col of columns) {
    const th = document.createElement("th");
    th.scope = "col";
    if (col.numeric) th.className = "is-num";
    const isSorted = listState.sortKey === col.key;
    th.setAttribute(
      "aria-sort",
      isSorted ? (listState.sortDir === "asc" ? "ascending" : "descending") : "none"
    );

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sort-btn";
    const arrow = isSorted ? (listState.sortDir === "asc" ? " ▲" : " ▼") : "";
    btn.textContent = `${col.label}${arrow}`;
    btn.addEventListener("click", () => {
      if (listState.sortKey === col.key) {
        listState.sortDir = listState.sortDir === "asc" ? "desc" : "asc";
      } else {
        listState.sortKey = col.key;
        listState.sortDir = col.defaultDir;
      }
      listState.page = 1;
      renderFlaggedList(getSnapshot());
    });
    th.appendChild(btn);
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  const start = (listState.page - 1) * PAGE_SIZE;
  const pageRows = sorted.slice(start, start + PAGE_SIZE);

  for (const p of pageRows) {
    const tr = document.createElement("tr");
    tr.tabIndex = 0;
    const isSelected = p.ProjectId === snapshot.selectedProjectId;
    if (isSelected) tr.className = "is-selected";
    tr.setAttribute("aria-selected", String(isSelected));

    const selectRow = () => {
      mapState.lastTriggerEl = tr;
      setDrawerOpen(false);
      selectProject(p.ProjectId);
    };
    tr.addEventListener("click", selectRow);
    tr.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectRow();
      }
    });

    const tdId = document.createElement("td");
    tdId.className = "num";
    tdId.textContent = p.ProjectId;
    tr.appendChild(tdId);

    const tdType = document.createElement("td");
    tdType.appendChild(document.createTextNode(p.type));
    if (p.lowConfidence) tdType.appendChild(makeTag("low confidence"));
    if (p.abcStandard) tdType.appendChild(makeTag("standard ABC"));
    tr.appendChild(tdType);

    const tdRegion = document.createElement("td");
    tdRegion.textContent = p.region;
    tr.appendChild(tdRegion);

    const tdProv = document.createElement("td");
    tdProv.textContent = p.province;
    tr.appendChild(tdProv);

    const tdYear = document.createElement("td");
    tdYear.className = "is-num";
    tdYear.textContent = String(p.fundingYear);
    tr.appendChild(tdYear);

    const tdRatio = document.createElement("td");
    tdRatio.className = "is-num";
    tdRatio.textContent = p.costRatio.toFixed(3);
    tr.appendChild(tdRatio);

    const tdCpd = document.createElement("td");
    tdCpd.className = "is-num";
    tdCpd.textContent = `${p.cpdRel.toFixed(1)}×`;
    tr.appendChild(tdCpd);

    const tdScore = document.createElement("td");
    tdScore.className = "is-num";
    tdScore.textContent = p.scorePctInType.toFixed(1);
    tr.appendChild(tdScore);

    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  scrollWrap.appendChild(table);
  container.appendChild(scrollWrap);

  const pager = document.createElement("div");
  pager.className = "list-pager";

  const rangeEnd = Math.min(start + PAGE_SIZE, sorted.length);
  const info = document.createElement("span");
  info.className = "num";
  info.textContent = `Showing ${start + 1}–${rangeEnd} of ${sorted.length.toLocaleString("en-US")} (page ${listState.page} of ${totalPages})`;
  pager.appendChild(info);

  const actions = document.createElement("div");
  actions.className = "pager-actions";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "btn-secondary";
  prevBtn.textContent = "Previous";
  prevBtn.disabled = listState.page <= 1;
  prevBtn.addEventListener("click", () => {
    if (listState.page > 1) {
      listState.page -= 1;
      renderFlaggedList(getSnapshot());
    }
  });

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "btn-secondary";
  nextBtn.textContent = "Next";
  nextBtn.disabled = listState.page >= totalPages;
  nextBtn.addEventListener("click", () => {
    if (listState.page < totalPages) {
      listState.page += 1;
      renderFlaggedList(getSnapshot());
    }
  });

  actions.appendChild(prevBtn);
  actions.appendChild(nextBtn);
  pager.appendChild(actions);
  container.appendChild(pager);
}

function addExtremeTagIfNeeded(li, pct) {
  if (pct < 5) {
    li.appendChild(makeTag("below 5th", "extreme"));
  } else if (pct > 95) {
    li.appendChild(makeTag("above 95th", "extreme"));
  }
}

function renderDetailPanel(snapshot) {
  const panel = document.getElementById("detail-panel");
  if (!panel) return;

  const p = snapshot.loaded ? snapshot.selectedProject : null;
  if (!p) {
    panel.hidden = true;
    panel.innerHTML = "";
    return;
  }

  const wasHidden = panel.hidden;
  panel.hidden = false;
  panel.innerHTML = "";

  const isFlaggedNow = p.scorePctInType >= snapshot.cutoff;
  const tText = snapshot.sensitivity.toFixed(1);

  const header = document.createElement("div");
  header.className = "detail-header";
  const statusWrap = document.createElement("div");
  if (isFlaggedNow) {
    statusWrap.appendChild(makeTag("Flagged", "flag"));
  } else {
    statusWrap.appendChild(makeTag("Not flagged"));
  }
  header.appendChild(statusWrap);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.id = "detail-close-btn";
  closeBtn.className = "btn-secondary btn-compact";
  closeBtn.setAttribute("aria-label", "Close project details");
  closeBtn.textContent = "Close";
  closeBtn.addEventListener("click", () => closeDetailPanel());
  header.appendChild(closeBtn);
  panel.appendChild(header);

  const statusText = document.createElement("p");
  statusText.className = "detail-status-text";
  statusText.textContent = isFlaggedNow
    ? "Flagged by the anomaly detection method: statistically unusual for its project type. This is an analytical finding that warrants further examination, not proof of wrongdoing."
    : `Not flagged at the current sensitivity (${tText}% per project type).`;
  panel.appendChild(statusText);

  const title = document.createElement("h2");
  title.className = "detail-project-title";
  title.textContent = p.projectName || (snapshot.detailsLoaded ? "Unnamed project" : "Loading project name…");
  panel.appendChild(title);

  const dlPrimary = document.createElement("dl");
  dlPrimary.className = "detail-dl";

  const addFact = (dl, term, val, numeric = false, extraNote = "") => {
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    if (numeric) dd.className = "num";
    dd.textContent = String(val);
    if (extraNote) {
      const note = document.createElement("p");
      note.className = "detail-note";
      note.textContent = extraNote;
      dd.appendChild(note);
    }
    dl.appendChild(dt);
    dl.appendChild(dd);
  };

  addFact(dlPrimary, "Project ID", p.ProjectId, true);
  addFact(dlPrimary, "Region", p.region);
  addFact(dlPrimary, "Province", p.province);
  addFact(dlPrimary, "Municipality", p.municipality);
  addFact(dlPrimary, "Project type", p.type);
  addFact(
    dlPrimary,
    "Implementing office",
    p.office || (snapshot.detailsLoaded ? "Not listed" : "Loading…")
  );
  addFact(dlPrimary, "ABC", formatPesos(p.abc), true);
  addFact(dlPrimary, "Contract cost", formatPesos(p.cost), true);
  addFact(dlPrimary, "Funding year", p.fundingYear, true);
  addFact(
    dlPrimary,
    "Start date",
    p.startDate || (snapshot.detailsLoaded ? "Not listed" : "Loading…"),
    true
  );
  addFact(
    dlPrimary,
    "Status",
    p.completionDate
      ? `Completed (${p.completionDate})`
      : snapshot.detailsLoaded
      ? "Completed"
      : "Completed (loading date…)"
  );
  panel.appendChild(dlPrimary);

  if (isFlaggedNow) {
    const compare = document.createElement("div");
    compare.className = "detail-compare";

    const compHeading = document.createElement("h3");
    compHeading.textContent = "Why it was flagged";
    compare.appendChild(compHeading);

    const ul = document.createElement("ul");

    const liRatio = document.createElement("li");
    liRatio.textContent = `Cost ratio is ${p.costRatio.toFixed(3)} (${formatOrdinal(p.costRatioPctInType)} percentile for this type; lower means a deeper under-bid).`;
    addExtremeTagIfNeeded(liRatio, p.costRatioPctInType);
    ul.appendChild(liRatio);

    const liCpd = document.createElement("li");
    liCpd.textContent = `Cost per day is ${p.cpdRel.toFixed(1)}× the median for this type.`;
    ul.appendChild(liCpd);

    const liDur = document.createElement("li");
    liDur.textContent = `Duration of ${p.durationDays.toLocaleString("en-US")} days is at the ${formatOrdinal(p.durationPctInType)} percentile for this type.`;
    addExtremeTagIfNeeded(liDur, p.durationPctInType);
    ul.appendChild(liDur);

    const liCost = document.createElement("li");
    liCost.textContent = `Contract cost is at the ${formatOrdinal(p.costPctInType)} percentile for this type.`;
    addExtremeTagIfNeeded(liCost, p.costPctInType);
    ul.appendChild(liCost);

    if (p.abcStandard) {
      const liStd = document.createElement("li");
      liStd.textContent =
        "The ABC is one of the standard values (PHP 49M or 96.5M), so the bid discount is measured from a common ceiling.";
      ul.appendChild(liStd);
    }

    if (p.lowConfidence) {
      const liLow = document.createElement("li");
      liLow.textContent =
        "This project's type is one of 10 minor types pooled for scoring (78 projects), so the flag has low confidence.";
      ul.appendChild(liLow);
    }

    compare.appendChild(ul);
    panel.appendChild(compare);
  }

  const secondaryDetails = document.createElement("details");
  secondaryDetails.className = "table-details detail-secondary";
  const secSum = document.createElement("summary");
  secSum.textContent = "Secondary details";
  secondaryDetails.appendChild(secSum);

  const dlSec = document.createElement("dl");
  dlSec.className = "detail-dl";
  addFact(dlSec, "Cost variance %", formatSignedPct(p.cvPct), true);
  addFact(dlSec, "Duration", `${p.durationDays.toLocaleString("en-US")} days`, true);
  addFact(dlSec, "Score percentile in type", p.scorePctInType.toFixed(1), true);
  addFact(
    dlSec,
    "Standard ABC",
    p.abcStandard ? "Yes (PHP 49M or 96.5M)" : "No"
  );
  addFact(
    dlSec,
    "Low-confidence type",
    p.lowConfidence ? "Yes (pooled 10 minor types, 78 projects)" : "No"
  );
  if (SHOW_CONTRACTOR) {
    addFact(
      dlSec,
      "Contractor (as listed in the data)",
      p.contractorRaw,
      false,
      "Contractor names are not entity-resolved; aliases and joint ventures appear as listed."
    );
  }
  secondaryDetails.appendChild(dlSec);
  panel.appendChild(secondaryDetails);

  if (wasHidden) {
    panel.focus({ preventScroll: true });
  }
}

function activeTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function tooltipHtml(projectId, type) {
  return `<strong>${escapeHtml(projectId)}</strong><br>${escapeHtml(type)}`;
}

function mapColors(theme) {
  if (theme === "dark") {
    return {
      flag: "#F56565",
      stroke: "#E8EEF1",
      neutral: "#718096",
      water: "#63B3ED",
      ink: "#13222C",
    };
  }
  return {
    flag: "#c53030",
    stroke: "#13222C",
    neutral: "#a0aec0",
    water: "#2b6cb0",
    ink: "#13222C",
  };
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isValidCoord(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= 4 &&
    lat <= 22 &&
    lon >= 116 &&
    lon <= 128
  );
}

function isWebGLAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(
      window.WebGLRenderingContext &&
      (c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

function coordKey(lat, lon) {
  return `${Number(lon).toFixed(5)},${Number(lat).toFixed(5)}`;
}

function getMapPadding(includeDetail) {
  const isDesktop = window.innerWidth >= 768;
  const el = document.getElementById("map-canvas");
  const height = el ? el.clientHeight : 600;
  return {
    top: 24,
    bottom: includeDetail && !isDesktop ? Math.round(height * 0.42) : isDesktop ? 24 : 92,
    left: isDesktop && !mapState.controlsCollapsed ? 304 : 24,
    right: includeDetail && isDesktop ? 376 : 24,
  };
}

function fitPhilippines(animate = false) {
  if (!mapState.map) return;
  const bounds = mapState.validBounds || PH_BOUNDS;
  const isDesktop = window.innerWidth >= 768;
  const leftPad = isDesktop && !mapState.controlsCollapsed ? 304 : 24;
  mapState.map.fitBounds(bounds, {
    padding: { top: 24, bottom: 108, left: leftPad, right: 24 },
    duration: animate && !prefersReducedMotion() ? 750 : 0,
  });
}

function ensureLowConfIcon(strokeHex) {
  const map = mapState.map;
  if (!map || !mapState.styleReady) return;
  const size = 40;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 15, 0, Math.PI * 2);
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = strokeHex;
  ctx.stroke();
  const imgData = ctx.getImageData(0, 0, size, size);
  if (map.hasImage("lowconf-ring-icon")) {
    map.updateImage("lowconf-ring-icon", imgData);
  } else {
    map.addImage("lowconf-ring-icon", imgData, { pixelRatio: 2 });
  }
}

function updateMapTheme() {
  if (!mapState.map || typeof maplibregl === "undefined") return;
  const map = mapState.map;
  const theme = activeTheme();
  const colors = mapColors(theme);
  mapState.tileTheme = theme;

  if (map.getLayer("carto-light") && map.getLayer("carto-dark")) {
    map.setLayoutProperty("carto-light", "visibility", theme === "dark" ? "none" : "visible");
    map.setLayoutProperty("carto-dark", "visibility", theme === "dark" ? "visible" : "none");
  }

  if (map.getLayer("unflagged-points")) {
    map.setPaintProperty("unflagged-points", "circle-color", colors.water);
  }
  if (map.getLayer("flagged-points")) {
    map.setPaintProperty("flagged-points", "circle-color", colors.flag);
    map.setPaintProperty("flagged-points", "circle-stroke-color", [
      "case",
      ["get", "lowConfidence"],
      colors.stroke,
      "#FFFFFF",
    ]);
  }
  if (map.getLayer("excluded-points")) {
    map.setPaintProperty("excluded-points", "circle-stroke-color", colors.neutral);
  }
  if (map.getLayer("spider-legs")) {
    map.setPaintProperty("spider-legs", "line-color", colors.stroke);
  }
  if (mapState.styleReady) {
    ensureLowConfIcon(colors.stroke);
  }
}

function clearClusterMarkers() {
  for (const entry of mapState.clusterMarkers.values()) {
    entry.marker.remove();
  }
  mapState.clusterMarkers.clear();
}

function syncClusterMarkers() {
  mapState.clusterSyncScheduled = false;
  const map = mapState.map;
  if (!map || !map.getLayer("clusters-hit")) return;

  const features = map.queryRenderedFeatures({ layers: ["clusters-hit"] });
  const active = new Map();
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const props = f.properties || {};
    const cid = props.cluster_id;
    if (cid == null || active.has(cid)) continue;
    active.set(cid, f);
  }

  for (const [cid, entry] of mapState.clusterMarkers.entries()) {
    if (!active.has(cid)) {
      entry.marker.remove();
      mapState.clusterMarkers.delete(cid);
    }
  }

  for (const [cid, f] of active.entries()) {
    const props = f.properties || {};
    const total = Number(props.point_count) || 0;
    const flaggedN = Number(props.flaggedCount) || 0;
    const coords = f.geometry.coordinates;
    const stateKey = `${total}|${flaggedN}|${coords[0].toFixed(5)}|${coords[1].toFixed(5)}`;
    const existing = mapState.clusterMarkers.get(cid);
    if (existing && existing.key === stateKey) continue;
    if (existing) existing.marker.remove();

    const size = total >= 1000 ? 40 : total >= 100 ? 34 : 30;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = flaggedN > 0 ? "map-cluster map-cluster-has-flags" : "map-cluster";
    btn.style.width = `${size}px`;
    btn.style.height = `${size}px`;
    btn.setAttribute(
      "aria-label",
      flaggedN > 0
        ? `Cluster of ${total} projects, ${flaggedN} flagged. Activate to zoom in.`
        : `Cluster of ${total} projects. Activate to zoom in.`
    );
    const totalSpan = document.createElement("span");
    totalSpan.textContent = String(total);
    btn.appendChild(totalSpan);
    if (flaggedN > 0) {
      const badge = document.createElement("span");
      badge.className = "cluster-flag-badge";
      badge.textContent = String(flaggedN);
      btn.appendChild(badge);
    }

    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const src = map.getSource("projects");
      if (!src || typeof src.getClusterExpansionZoom !== "function") return;
      try {
        const expZoom = await src.getClusterExpansionZoom(cid);
        const nextZoom = Math.min(Math.max(Number(expZoom) || 13, map.getZoom() + 1), 16);
        map.easeTo({
          center: coords,
          zoom: nextZoom,
          duration: prefersReducedMotion() ? 0 : 450,
        });
      } catch {
        map.easeTo({
          center: coords,
          zoom: Math.min(map.getZoom() + 2, 16),
          duration: prefersReducedMotion() ? 0 : 450,
        });
      }
    });

    const marker = new maplibregl.Marker({ element: btn, anchor: "center" })
      .setLngLat(coords)
      .addTo(map);
    mapState.clusterMarkers.set(cid, { marker, key: stateKey });
  }
}

function scheduleClusterSync() {
  if (mapState.clusterSyncScheduled) return;
  mapState.clusterSyncScheduled = true;
  requestAnimationFrame(() => syncClusterMarkers());
}

function clearSpiderfy() {
  for (let i = 0; i < mapState.spiderMarkers.length; i++) {
    mapState.spiderMarkers[i].remove();
  }
  mapState.spiderMarkers = [];
  mapState.spiderCoordKey = null;
  if (mapState.hoverPopup) mapState.hoverPopup.remove();
  const src = mapState.map ? mapState.map.getSource("spiderLines") : null;
  if (src) {
    src.setData({ type: "FeatureCollection", features: [] });
  }
}

function updateSpiderSelectionClasses(selectedId) {
  for (let i = 0; i < mapState.spiderMarkers.length; i++) {
    const btn = mapState.spiderMarkers[i].getElement();
    const pid = btn.dataset.projectId;
    btn.classList.toggle("is-selected", pid === selectedId);
  }
}

function spiderfyStack(anchorLonLat, stack, cutoff, selectedId) {
  const map = mapState.map;
  if (!map || stack.length <= 1) return;
  clearSpiderfy();

  const key = coordKey(anchorLonLat[1], anchorLonLat[0]);
  mapState.spiderCoordKey = key;

  const centerPx = map.project(anchorLonLat);
  const count = stack.length;
  const radius = count <= 4 ? 30 : count <= 8 ? 40 : 50;
  const lineFeatures = [];

  for (let i = 0; i < count; i++) {
    const p = stack[i];
    const angle = (2 * Math.PI * i) / count - Math.PI / 2;
    const pt = {
      x: centerPx.x + radius * Math.cos(angle),
      y: centerPx.y + radius * Math.sin(angle),
    };
    const ll = map.unproject(pt);
    const isFlag = p.scorePctInType >= cutoff;

    lineFeatures.push({
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [anchorLonLat, [ll.lng, ll.lat]],
      },
      properties: {},
    });

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.projectId = p.ProjectId;
    btn.className = [
      "spider-marker",
      isFlag ? "is-flagged" : "is-unflagged",
      isFlag && p.lowConfidence ? "is-low-conf" : "",
      p.ProjectId === selectedId ? "is-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    btn.setAttribute(
      "aria-label",
      `${p.ProjectId}, ${p.type}, ${isFlag ? "Flagged" : "Not flagged"}`
    );

    const showTip = () => {
      if (!mapState.hoverPopup) return;
      mapState.hoverPopup.setLngLat([ll.lng, ll.lat]).setHTML(tooltipHtml(p.ProjectId, p.type)).addTo(map);
    };
    const hideTip = () => {
      if (mapState.hoverPopup) mapState.hoverPopup.remove();
    };
    btn.addEventListener("mouseenter", showTip);
    btn.addEventListener("mouseleave", hideTip);
    btn.addEventListener("focus", showTip);
    btn.addEventListener("blur", hideTip);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      mapState.lastTriggerEl = btn;
      selectProject(p.ProjectId);
    });

    const marker = new maplibregl.Marker({ element: btn, anchor: "center" })
      .setLngLat([ll.lng, ll.lat])
      .addTo(map);
    mapState.spiderMarkers.push(marker);
  }

  const src = map.getSource("spiderLines");
  if (src) {
    src.setData({ type: "FeatureCollection", features: lineFeatures });
  }
}

function handlePointClick(e) {
  const map = mapState.map;
  if (!map || !e.features || !e.features.length) return;
  const props = e.features[0].properties || {};
  const pid = props.id;
  if (!pid) return;
  const p = mapState.projectById.get(pid);
  if (!p) return;

  const snap = getSnapshot();
  const stack = mapState.coordGroups.get(coordKey(p.lat, p.lon)) || [p];
  if (stack.length > 1) {
    const anchor = [p.lon, p.lat];
    if (map.getZoom() < 13) {
      map.easeTo({
        center: anchor,
        zoom: 14,
        duration: prefersReducedMotion() ? 0 : 450,
      });
      map.once("moveend", () => {
        spiderfyStack(anchor, stack, snap.cutoff, snap.selectedProjectId);
      });
    } else {
      spiderfyStack(anchor, stack, snap.cutoff, snap.selectedProjectId);
    }
    return;
  }

  clearSpiderfy();
  mapState.lastTriggerEl = document.getElementById("map-canvas");
  selectProject(pid);
}

function initMap() {
  const el = document.getElementById("map-canvas");
  if (!el) return;
  if (typeof maplibregl === "undefined" || !isWebGLAvailable()) {
    el.innerHTML = `<p class="map-webgl-fallback" role="alert">Interactive map requires WebGL, which is unavailable in this browser. Use the Flagged list button to inspect projects.</p>`;
    return;
  }

  const theme = activeTheme();
  const colors = mapColors(theme);
  const keyQuery = CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : "";
  const cartoUrls = (stylePath) =>
    ["a", "b", "c", "d"].map(
      (s) => `https://${s}.basemaps.cartocdn.com/${stylePath}/{z}/{x}/{y}.png${keyQuery}`
    );

  let map;
  try {
    map = new maplibregl.Map({
      container: el,
      attributionControl: false,
      minZoom: 4,
      maxZoom: 19,
      bounds: PH_BOUNDS,
      fitBoundsOptions: { padding: { top: 24, bottom: 108, left: 304, right: 24 } },
      style: {
        version: 8,
        sources: {
          cartoLight: {
            type: "raster",
            tiles: cartoUrls("light_all"),
            tileSize: 256,
            maxzoom: 19,
            attribution: CARTO_ATTR,
          },
          cartoDark: {
            type: "raster",
            tiles: cartoUrls("dark_all"),
            tileSize: 256,
            maxzoom: 19,
            attribution: CARTO_ATTR,
          },
          projects: {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
            cluster: true,
            clusterMaxZoom: 12,
            clusterRadius: 45,
            clusterProperties: {
              flaggedCount: ["+", ["case", ["get", "flagged"], 1, 0]],
            },
          },
          excluded: {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          },
          spiderLines: {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          },
          selection: {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          },
        },
        layers: [
          {
            id: "carto-light",
            type: "raster",
            source: "cartoLight",
            layout: { visibility: theme === "dark" ? "none" : "visible" },
          },
          {
            id: "carto-dark",
            type: "raster",
            source: "cartoDark",
            layout: { visibility: theme === "dark" ? "visible" : "none" },
          },
          {
            id: "excluded-points",
            type: "circle",
            source: "excluded",
            layout: { visibility: "none" },
            paint: {
              "circle-radius": 5,
              "circle-color": "rgba(0,0,0,0)",
              "circle-stroke-color": colors.neutral,
              "circle-stroke-width": 1.5,
              "circle-stroke-opacity": 0.85,
            },
          },
          {
            id: "unflagged-points",
            type: "circle",
            source: "projects",
            filter: ["all", ["!", ["has", "point_count"]], ["!", ["get", "flagged"]]],
            paint: {
              "circle-radius": 4.5,
              "circle-color": colors.water,
              "circle-opacity": 0.88,
              "circle-stroke-color": "#FFFFFF",
              "circle-stroke-width": 1,
              "circle-stroke-opacity": 0.9,
            },
          },
          {
            id: "flagged-points",
            type: "circle",
            source: "projects",
            filter: ["all", ["!", ["has", "point_count"]], ["get", "flagged"]],
            paint: {
              "circle-radius": 7.5,
              "circle-color": colors.flag,
              "circle-opacity": 0.95,
              "circle-stroke-color": ["case", ["get", "lowConfidence"], colors.stroke, "#FFFFFF"],
              "circle-stroke-width": 2.5,
            },
          },
          {
            id: "spider-legs",
            type: "line",
            source: "spiderLines",
            paint: {
              "line-color": colors.stroke,
              "line-width": 1.25,
              "line-opacity": 0.8,
            },
          },
          {
            id: "selection-halo",
            type: "circle",
            source: "selection",
            paint: {
              "circle-radius": 11,
              "circle-color": "rgba(0,0,0,0)",
              "circle-stroke-color": "#FFFFFF",
              "circle-stroke-width": 5,
              "circle-stroke-opacity": 0.95,
            },
          },
          {
            id: "selection-ring",
            type: "circle",
            source: "selection",
            paint: {
              "circle-radius": 11,
              "circle-color": "rgba(0,0,0,0)",
              "circle-stroke-color": "#13222C",
              "circle-stroke-width": 2.5,
              "circle-stroke-opacity": 1,
            },
          },
          {
            id: "clusters-hit",
            type: "circle",
            source: "projects",
            filter: ["has", "point_count"],
            paint: {
              "circle-radius": 18,
              "circle-color": "#000000",
              "circle-opacity": 0.01,
            },
          },
        ],
      },
    });
  } catch {
    el.innerHTML = `<p class="map-webgl-fallback" role="alert">Interactive map requires WebGL, which is unavailable in this browser. Use the Flagged list button to inspect projects.</p>`;
    return;
  }

  mapState.map = map;
  mapState.tileTheme = theme;
  mapState.hoverPopup = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 10,
  });
  mapState.excludedPopup = new maplibregl.Popup({
    closeButton: true,
    closeOnClick: true,
    offset: 10,
  });

  map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");

  map.on("load", () => {
    mapState.styleReady = true;
    ensureLowConfIcon(mapColors(activeTheme()).stroke);
    if (!map.getLayer("flagged-lowconf-ring")) {
      map.addLayer(
        {
          id: "flagged-lowconf-ring",
          type: "symbol",
          source: "projects",
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            ["get", "flagged"],
            ["get", "lowConfidence"],
          ],
          layout: {
            "icon-image": "lowconf-ring-icon",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        },
        "spider-legs"
      );
    }
    syncClusterMarkers();
  });

  map.on("move", () => scheduleClusterSync());
  map.on("zoom", () => {
    if (map.getZoom() < 12.5 && mapState.spiderMarkers.length) {
      clearSpiderfy();
    }
    scheduleClusterSync();
  });
  map.on("sourcedata", (e) => {
    if (e.sourceId === "projects" && e.isSourceLoaded) {
      scheduleClusterSync();
    }
  });
  map.on("idle", () => scheduleClusterSync());

  const showPointHover = (e) => {
    if (!e.features || !e.features.length) return;
    const f = e.features[0];
    const props = f.properties || {};
    map.getCanvas().style.cursor = "pointer";
    mapState.hoverPopup
      .setLngLat(f.geometry.coordinates)
      .setHTML(tooltipHtml(props.id, props.type))
      .addTo(map);
  };
  const clearHover = () => {
    map.getCanvas().style.cursor = "";
    if (mapState.hoverPopup) mapState.hoverPopup.remove();
  };

  for (const layerId of ["flagged-points", "unflagged-points"]) {
    map.on("mouseenter", layerId, showPointHover);
    map.on("mousemove", layerId, showPointHover);
    map.on("mouseleave", layerId, clearHover);
    map.on("click", layerId, handlePointClick);
  }

  map.on("mouseenter", "excluded-points", showPointHover);
  map.on("mouseleave", "excluded-points", clearHover);
  map.on("click", "excluded-points", (e) => {
    if (!e.features || !e.features.length) return;
    const f = e.features[0];
    mapState.excludedPopup
      .setLngLat(f.geometry.coordinates)
      .setText("No ABC available. Not scored (clustered contract or MYCA).")
      .addTo(map);
  });

  map.on("click", (e) => {
    if (!mapState.spiderMarkers.length) return;
    const hits = map.queryRenderedFeatures(e.point, {
      layers: ["flagged-points", "unflagged-points"],
    });
    if (!hits.length) clearSpiderfy();
  });

  fitPhilippines(false);

  const zoomInBtn = document.getElementById("map-zoom-in");
  const zoomOutBtn = document.getElementById("map-zoom-out");
  const resetViewBtn = document.getElementById("map-reset-view");
  if (zoomInBtn) {
    zoomInBtn.addEventListener("click", () =>
      map.zoomIn({ duration: prefersReducedMotion() ? 0 : 250 })
    );
  }
  if (zoomOutBtn) {
    zoomOutBtn.addEventListener("click", () =>
      map.zoomOut({ duration: prefersReducedMotion() ? 0 : 250 })
    );
  }
  if (resetViewBtn) {
    resetViewBtn.addEventListener("click", () => {
      clearSpiderfy();
      fitPhilippines(!prefersReducedMotion());
    });
  }

  const toggleExcluded = document.getElementById("toggle-excluded");
  if (toggleExcluded) {
    toggleExcluded.addEventListener("change", (e) => {
      mapState.showExcluded = e.target.checked;
      if (map.getLayer("excluded-points")) {
        map.setLayoutProperty(
          "excluded-points",
          "visibility",
          mapState.showExcluded ? "visible" : "none"
        );
      }
      if (!mapState.showExcluded && mapState.excludedPopup) {
        mapState.excludedPopup.remove();
      }
    });
  }
}

function buildStaticMapLayers(snapshot) {
  if (!mapState.map || mapState.baseLayersBuilt) return;

  const scoredPayload = snapshot.allProjects || [];
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  let invalidCount = 0;

  for (let i = 0; i < scoredPayload.length; i++) {
    const p = scoredPayload[i];
    mapState.projectById.set(p.ProjectId, p);
    if (!isValidCoord(p.lat, p.lon)) {
      invalidCount += 1;
      continue;
    }
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }

  mapState.invalidCoordCount = invalidCount;
  if (Number.isFinite(minLon) && Number.isFinite(minLat)) {
    mapState.validBounds = [
      [minLon, minLat],
      [maxLon, maxLat],
    ];
    fitPhilippines(false);
  }

  const excludedFeatures = [];
  for (const ex of snapshot.excluded || []) {
    if (!isValidCoord(ex.lat, ex.lon)) continue;
    excludedFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [ex.lon, ex.lat] },
      properties: { id: ex.ProjectId, type: ex.type },
    });
  }
  const excludedSrc = mapState.map.getSource("excluded");
  if (excludedSrc) {
    excludedSrc.setData({ type: "FeatureCollection", features: excludedFeatures });
  }

  mapState.baseLayersBuilt = true;
}

function renderMapMarkers(snapshot) {
  if (!mapState.map) return;
  const sig = `${snapshot.sensitivity}|${JSON.stringify(snapshot.filters)}`;
  if (sig === mapState.lastClusterSignature) return;
  mapState.lastClusterSignature = sig;

  clearSpiderfy();

  const cutoff = snapshot.cutoff;
  const visible = snapshot.visibleProjects;
  const unflaggedFeatures = [];
  const flaggedFeatures = [];
  const groups = new Map();

  for (let i = 0; i < visible.length; i++) {
    const p = visible[i];
    if (!isValidCoord(p.lat, p.lon)) continue;

    const k = coordKey(p.lat, p.lon);
    let bucket = groups.get(k);
    if (!bucket) {
      bucket = [];
      groups.set(k, bucket);
    }
    bucket.push(p);

    const isFlag = p.scorePctInType >= cutoff;
    const feat = {
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: {
        id: p.ProjectId,
        type: p.type,
        flagged: isFlag,
        lowConfidence: !!p.lowConfidence,
      },
    };
    if (isFlag) flaggedFeatures.push(feat);
    else unflaggedFeatures.push(feat);
  }

  mapState.coordGroups = groups;

  const src = mapState.map.getSource("projects");
  if (src) {
    src.setData({
      type: "FeatureCollection",
      features: unflaggedFeatures.concat(flaggedFeatures),
    });
  }
  scheduleClusterSync();
}

function renderMapSelection(snapshot, allowFly) {
  const map = mapState.map;
  if (!map) return;
  const p = snapshot.selectedProject;
  const nextId = p ? p.ProjectId : null;
  const idChanged = nextId !== mapState.lastSelectedId;
  mapState.lastSelectedId = nextId;

  const selSrc = map.getSource("selection");
  if (!p || !isValidCoord(p.lat, p.lon)) {
    if (selSrc) selSrc.setData({ type: "FeatureCollection", features: [] });
    updateSpiderSelectionClasses(null);
    return;
  }

  if (selSrc) {
    selSrc.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
          properties: { id: p.ProjectId },
        },
      ],
    });
  }
  updateSpiderSelectionClasses(p.ProjectId);

  if (allowFly && idChanged) {
    const targetZoom = Math.max(map.getZoom(), 14);
    const padding = getMapPadding(true);
    const key = coordKey(p.lat, p.lon);
    const stack = mapState.coordGroups.get(key) || [];

    if (prefersReducedMotion()) {
      map.jumpTo({ center: [p.lon, p.lat], zoom: targetZoom, padding });
    } else {
      map.flyTo({
        center: [p.lon, p.lat],
        zoom: targetZoom,
        padding,
        duration: 950,
        essential: true,
      });
    }

    if (stack.length > 1) {
      map.once("moveend", () => {
        if (mapState.lastSelectedId === p.ProjectId) {
          spiderfyStack([p.lon, p.lat], stack, snapshot.cutoff, p.ProjectId);
        }
      });
    } else if (mapState.spiderCoordKey && mapState.spiderCoordKey !== key) {
      clearSpiderfy();
    }
  }
}

function renderMap(snapshot) {
  if (!mapState.map || !snapshot.loaded) return;
  buildStaticMapLayers(snapshot);
  renderMapMarkers(snapshot);
  renderMapSelection(snapshot, true);
}

function chartThemeColors(theme) {
  if (theme === "dark") {
    return {
      ink: "#E8EEF1",
      muted: "#A9BAC4",
      grid: "#243847",
      flag: "#F56565",
      water: "#63B3ED",
    };
  }
  return {
    ink: "#13222C",
    muted: "#43535E",
    grid: "#CBD5DC",
    flag: "#c53030",
    water: "#2b6cb0",
  };
}

function computeSanityBreakdowns(snapshot) {
  const all = snapshot.allProjects || [];
  const total = all.length || 1;
  const cutoff = snapshot.cutoff;

  const regionMap = new Map();
  const stratumMap = new Map();

  for (const p of all) {
    const isFlag = p.scorePctInType >= cutoff;

    let reg = regionMap.get(p.region);
    if (!reg) {
      reg = { region: p.region, n: 0, flagged: 0 };
      regionMap.set(p.region, reg);
    }
    reg.n += 1;
    if (isFlag) reg.flagged += 1;

    const stratumName = p.lowConfidence ? "Other (10 minor types)" : p.type;
    let st = stratumMap.get(stratumName);
    if (!st) {
      st = { type: stratumName, n: 0, flagged: 0, lowConfidence: p.lowConfidence };
      stratumMap.set(stratumName, st);
    }
    st.n += 1;
    if (isFlag) st.flagged += 1;
  }

  let totalFlagged = 0;
  for (const r of regionMap.values()) totalFlagged += r.flagged;

  const byRegion = Array.from(regionMap.values()).map((r) => ({
    region: r.region,
    n: r.n,
    flagged: r.flagged,
    flagRatePct: (r.flagged / r.n) * 100,
    shareOfProjectsPct: (r.n / total) * 100,
    shareOfFlagsPct: totalFlagged ? (r.flagged / totalFlagged) * 100 : 0,
  }));
  byRegion.sort((a, b) => b.flagRatePct - a.flagRatePct || b.n - a.n);

  const byType = Array.from(stratumMap.values()).map((s) => ({
    type: s.type,
    n: s.n,
    flagged: s.flagged,
    lowConfidence: s.lowConfidence,
    flagRatePct: (s.flagged / s.n) * 100,
    shareOfProjectsPct: (s.n / total) * 100,
    shareOfFlagsPct: totalFlagged ? (s.flagged / totalFlagged) * 100 : 0,
  }));
  byType.sort((a, b) => Number(a.lowConfidence) - Number(b.lowConfidence) || b.n - a.n);

  return { total, totalFlagged, byRegion, byType };
}

function renderSanityOverlap(snapshot) {
  if (sanityState.overlapRendered) return;
  const host = document.getElementById("sanity-overlap");
  const overlap = snapshot.summary?.flags?.extremeOverlapAt2_4;
  if (!host || !overlap) return;

  host.innerHTML = "";
  const tableWrap = document.createElement("div");
  tableWrap.className = "table-scroll";
  const table = document.createElement("table");
  table.className = "plain-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th scope="col">Group at 2.4% sensitivity</th>
        <th scope="col" class="is-num">Projects</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Flagged by Isolation Forest and extreme cost variance (&lt; −10% or &gt; +5%)</td>
        <td class="is-num">${overlap.flaggedAndExtreme.toLocaleString("en-US")}</td>
      </tr>
      <tr>
        <td>Flagged at 2.4% only (unusual cost, duration, or cost per day within type)</td>
        <td class="is-num">${overlap.flaggedOnly.toLocaleString("en-US")}</td>
      </tr>
      <tr>
        <td>Extreme cost variance only (not in top 2.4% within-type score)</td>
        <td class="is-num">${overlap.extremeOnly.toLocaleString("en-US")}</td>
      </tr>
      <tr>
        <td>Total extreme-variance projects in paper / total flagged at 2.4%</td>
        <td class="is-num">${overlap.extremeTotal.toLocaleString("en-US")} / ${overlap.flaggedTotal.toLocaleString("en-US")}</td>
      </tr>
    </tbody>
  `;
  tableWrap.appendChild(table);
  host.appendChild(tableWrap);
  sanityState.overlapRendered = true;
}

function buildPlainTable(headers, rows) {
  const table = document.createElement("table");
  table.className = "plain-table";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const h of headers) {
    const th = document.createElement("th");
    th.scope = "col";
    if (h.numeric) th.className = "is-num";
    th.textContent = h.label;
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (const r of rows) {
    const tr = document.createElement("tr");
    for (let i = 0; i < headers.length; i++) {
      const td = document.createElement("td");
      if (headers[i].numeric) td.className = "is-num";
      td.textContent = String(r[i]);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  return table;
}

function renderSanity(snapshot) {
  if (!snapshot.loaded) return;
  renderSanityOverlap(snapshot);

  const theme = activeTheme();
  const key = `${theme}|${snapshot.sensitivity}`;
  if (key === sanityState.lastKey) return;
  sanityState.lastKey = key;

  const tText = snapshot.sensitivity.toFixed(1);
  const tRegEl = document.getElementById("sanity-t-region");
  const tTypeEl = document.getElementById("sanity-t-type");
  if (tRegEl) tRegEl.textContent = tText;
  if (tTypeEl) tTypeEl.textContent = tText;

  const { byRegion, byType } = computeSanityBreakdowns(snapshot);

  const regTableEl = document.getElementById("sanity-region-table");
  if (regTableEl) {
    regTableEl.innerHTML = "";
    regTableEl.appendChild(
      buildPlainTable(
        [
          { label: "Region", numeric: false },
          { label: "Projects", numeric: true },
          { label: "Share of projects", numeric: true },
          { label: `Flagged at ${tText}%`, numeric: true },
          { label: "Flag rate", numeric: true },
          { label: "Share of flags", numeric: true },
        ],
        byRegion.map((r) => [
          r.region,
          r.n.toLocaleString("en-US"),
          `${r.shareOfProjectsPct.toFixed(1)}%`,
          r.flagged.toLocaleString("en-US"),
          `${r.flagRatePct.toFixed(2)}%`,
          `${r.shareOfFlagsPct.toFixed(1)}%`,
        ])
      )
    );
  }

  const typeTableEl = document.getElementById("sanity-type-table");
  if (typeTableEl) {
    typeTableEl.innerHTML = "";
    typeTableEl.appendChild(
      buildPlainTable(
        [
          { label: "Project type stratum", numeric: false },
          { label: "Projects", numeric: true },
          { label: `Flagged at ${tText}%`, numeric: true },
          { label: "Flag rate", numeric: true },
          { label: "Share of flags", numeric: true },
        ],
        byType.map((s) => [
          s.type,
          s.n.toLocaleString("en-US"),
          s.flagged.toLocaleString("en-US"),
          `${s.flagRatePct.toFixed(2)}%`,
          `${s.shareOfFlagsPct.toFixed(1)}%`,
        ])
      )
    );
  }

  const regCanvas = document.getElementById("sanity-region-chart");
  const typeCanvas = document.getElementById("sanity-type-chart");
  if (typeof Chart === "undefined") {
    const regDetails = document.getElementById("sanity-region-details");
    const typeDetails = document.getElementById("sanity-type-details");
    if (regDetails) regDetails.open = true;
    if (typeDetails) typeDetails.open = true;
    return;
  }

  Chart.defaults.font.family = '"Public Sans", system-ui, -apple-system, sans-serif';
  Chart.defaults.font.size = 14;
  const colors = chartThemeColors(theme);

  const regLabels = byRegion.map((r) =>
    r.region.replace("National Capital Region", "NCR").replace("Cordillera Administrative Region", "CAR")
  );
  const regFlagData = byRegion.map((r) => Number(r.flagRatePct.toFixed(2)));
  const regShareData = byRegion.map((r) => Number(r.shareOfProjectsPct.toFixed(2)));

  if (regCanvas) {
    if (!sanityState.regionChart) {
      sanityState.regionChart = new Chart(regCanvas, {
        type: "bar",
        data: {
          labels: regLabels,
          datasets: [
            {
              label: `Flag rate in region (%)`,
              data: regFlagData,
              backgroundColor: colors.flag,
            },
            {
              label: "Share of all projects (%)",
              data: regShareData,
              backgroundColor: colors.water,
            },
          ],
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            legend: {
              position: "top",
              labels: { color: colors.ink, font: { size: 14 }, boxWidth: 14 },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              ticks: { color: colors.muted, font: { size: 14 }, callback: (v) => `${v}%` },
              grid: { color: colors.grid },
            },
            y: {
              ticks: { color: colors.ink, font: { size: 14 } },
              grid: { display: false },
            },
          },
        },
      });
    } else {
      const ch = sanityState.regionChart;
      ch.data.labels = regLabels;
      ch.data.datasets[0].data = regFlagData;
      ch.data.datasets[0].backgroundColor = colors.flag;
      ch.data.datasets[1].data = regShareData;
      ch.data.datasets[1].backgroundColor = colors.water;
      ch.options.plugins.legend.labels.color = colors.ink;
      ch.options.scales.x.ticks.color = colors.muted;
      ch.options.scales.x.grid.color = colors.grid;
      ch.options.scales.y.ticks.color = colors.ink;
      ch.update();
    }
  }

  const typeLabels = byType.map((s) =>
    s.type
      .replace("Construction of ", "")
      .replace("Rehabilitation / Major Repair of ", "Rehab: ")
  );
  const typeFlagData = byType.map((s) => Number(s.flagRatePct.toFixed(2)));

  if (typeCanvas) {
    if (!sanityState.typeChart) {
      sanityState.typeChart = new Chart(typeCanvas, {
        type: "bar",
        data: {
          labels: typeLabels,
          datasets: [
            {
              label: `Flag rate at ${tText}% (%)`,
              data: typeFlagData,
              backgroundColor: colors.flag,
            },
          ],
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            legend: {
              position: "top",
              labels: { color: colors.ink, font: { size: 14 }, boxWidth: 14 },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              suggestedMax: 4,
              ticks: { color: colors.muted, font: { size: 14 }, callback: (v) => `${v}%` },
              grid: { color: colors.grid },
            },
            y: {
              ticks: { color: colors.ink, font: { size: 14 } },
              grid: { display: false },
            },
          },
        },
      });
    } else {
      const ch = sanityState.typeChart;
      ch.data.labels = typeLabels;
      ch.data.datasets[0].label = `Flag rate at ${tText}% (%)`;
      ch.data.datasets[0].data = typeFlagData;
      ch.data.datasets[0].backgroundColor = colors.flag;
      ch.options.plugins.legend.labels.color = colors.ink;
      ch.options.scales.x.ticks.color = colors.muted;
      ch.options.scales.x.grid.color = colors.grid;
      ch.options.scales.y.ticks.color = colors.ink;
      ch.update();
    }
  }
}

function buildContractorRows(snapshot) {
  const map = new Map();
  const cutoff = snapshot.cutoff;
  for (const p of snapshot.allProjects || []) {
    const flagged = p.scorePctInType >= cutoff;
    for (const name of p.contractor || []) {
      let row = map.get(name);
      if (!row) {
        row = { name, projects: 0, flagged: 0 };
        map.set(name, row);
      }
      row.projects += 1;
      if (flagged) row.flagged += 1;
    }
  }
  const out = [];
  for (const r of map.values()) {
    if (r.projects >= contractorState.minProjects) {
      out.push({
        name: r.name,
        projects: r.projects,
        flagged: r.flagged,
        sharePct: (r.flagged / r.projects) * 100,
      });
    }
  }
  const factor = contractorState.sortDir === "asc" ? 1 : -1;
  out.sort((a, b) => {
    const k = contractorState.sortKey;
    let cmp = 0;
    if (k === "name") {
      cmp = a.name.localeCompare(b.name);
    } else {
      cmp = a[k] - b[k];
    }
    if (cmp !== 0) return cmp * factor;
    return b.flagged - a.flagged || b.projects - a.projects || a.name.localeCompare(b.name);
  });
  return out;
}

function updateContractorsTable(snapshot) {
  const wrap = document.getElementById("contractor-table-wrap");
  const countEl = document.getElementById("contractor-count-line");
  if (!wrap || !snapshot.loaded) return;

  const key = `${snapshot.sensitivity}|${contractorState.minProjects}`;
  if (key !== contractorState.lastKey) {
    contractorState.lastKey = key;
    contractorState.page = 1;
  }

  const rows = buildContractorRows(snapshot);
  const tText = snapshot.sensitivity.toFixed(1);
  if (countEl) {
    countEl.textContent = `${rows.length.toLocaleString("en-US")} standardized contractor names with at least ${contractorState.minProjects} projects (at ${tText}% per type).`;
  }

  wrap.innerHTML = "";
  if (rows.length === 0) {
    const empty = document.createElement("p");
    empty.className = "list-empty";
    empty.textContent = "No standardized contractor names meet that minimum project count.";
    wrap.appendChild(empty);
    return;
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (contractorState.page > totalPages) contractorState.page = totalPages;

  const cols = [
    { key: "name", label: "Contractor (standardized)", numeric: false, defaultDir: "asc" },
    { key: "projects", label: "Projects", numeric: true, defaultDir: "desc" },
    { key: "flagged", label: `Flagged at ${tText}%`, numeric: true, defaultDir: "desc" },
    { key: "sharePct", label: "Share flagged", numeric: true, defaultDir: "desc" },
  ];

  const scroll = document.createElement("div");
  scroll.className = "table-scroll";
  const table = document.createElement("table");
  table.className = "plain-table";

  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const col of cols) {
    const th = document.createElement("th");
    th.scope = "col";
    if (col.numeric) th.className = "is-num";
    const sorted = contractorState.sortKey === col.key;
    th.setAttribute(
      "aria-sort",
      sorted ? (contractorState.sortDir === "asc" ? "ascending" : "descending") : "none"
    );
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sort-btn";
    const arrow = sorted ? (contractorState.sortDir === "asc" ? " ▲" : " ▼") : "";
    btn.textContent = `${col.label}${arrow}`;
    btn.addEventListener("click", () => {
      if (contractorState.sortKey === col.key) {
        contractorState.sortDir = contractorState.sortDir === "asc" ? "desc" : "asc";
      } else {
        contractorState.sortKey = col.key;
        contractorState.sortDir = col.defaultDir;
      }
      contractorState.page = 1;
      updateContractorsTable(getSnapshot());
    });
    th.appendChild(btn);
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  const start = (contractorState.page - 1) * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);
  for (const r of pageRows) {
    const tr = document.createElement("tr");
    const tdName = document.createElement("td");
    tdName.textContent = r.name;
    const tdProj = document.createElement("td");
    tdProj.className = "is-num";
    tdProj.textContent = r.projects.toLocaleString("en-US");
    const tdFlag = document.createElement("td");
    tdFlag.className = "is-num";
    tdFlag.textContent = r.flagged.toLocaleString("en-US");
    const tdShare = document.createElement("td");
    tdShare.className = "is-num";
    tdShare.textContent = `${r.sharePct.toFixed(1)}%`;
    tr.append(tdName, tdProj, tdFlag, tdShare);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  scroll.appendChild(table);
  wrap.appendChild(scroll);

  if (totalPages > 1) {
    const pager = document.createElement("div");
    pager.className = "list-pager";
    const end = Math.min(start + PAGE_SIZE, rows.length);
    const info = document.createElement("span");
    info.className = "num";
    info.textContent = `Showing ${start + 1}–${end} of ${rows.length.toLocaleString("en-US")} (page ${contractorState.page} of ${totalPages})`;
    const actions = document.createElement("div");
    actions.className = "pager-actions";

    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "btn-secondary";
    prev.textContent = "Previous";
    prev.disabled = contractorState.page <= 1;
    prev.addEventListener("click", () => {
      if (contractorState.page > 1) {
        contractorState.page -= 1;
        updateContractorsTable(getSnapshot());
      }
    });

    const next = document.createElement("button");
    next.type = "button";
    next.className = "btn-secondary";
    next.textContent = "Next";
    next.disabled = contractorState.page >= totalPages;
    next.addEventListener("click", () => {
      if (contractorState.page < totalPages) {
        contractorState.page += 1;
        updateContractorsTable(getSnapshot());
      }
    });

    actions.append(prev, next);
    pager.append(info, actions);
    wrap.appendChild(pager);
  }
}

function renderContractors(snapshot) {
  const host = document.getElementById("contractors-body");
  if (!host) return;

  if (!SHOW_CONTRACTOR) {
    host.innerHTML = `<p>Contractor names are hidden by configuration (<code>SHOW_CONTRACTOR = false</code>).</p>`;
    return;
  }

  if (!snapshot.loaded) return;

  if (!contractorState.shellBuilt) {
    host.innerHTML = `
      <ul>
        <li>Contractor is never a model input; this table is a post-hoc descriptive tabulation only.</li>
        <li>Names are standardized by stripping "FORMERLY…"/"FOR…" tags and splitting "/" joint ventures, but they are not entity-resolved (aliases and truncated strings remain separate).</li>
        <li>Joint-venture contracts (1,313 contracts, 13.5% of rows) count once for each listed partner.</li>
        <li>Small project counts are unstable (48% of raw contractor strings appear on a single project).</li>
        <li>Higher flag shares reflect cost and duration variance only and are not evidence of wrongdoing.</li>
      </ul>
      <div class="contractor-controls">
        <label for="contractor-min-projects">Minimum projects</label>
        <input id="contractor-min-projects" type="number" min="1" max="113" step="1" value="${contractorState.minProjects}">
        <span id="contractor-count-line" class="num"></span>
      </div>
      <div id="contractor-table-wrap"></div>
    `;
    const minInput = document.getElementById("contractor-min-projects");
    if (minInput) {
      minInput.addEventListener("input", (e) => {
        const val = parseInt(e.target.value, 10);
        if (!Number.isNaN(val) && val >= 1) {
          contractorState.minProjects = val;
          updateContractorsTable(getSnapshot());
        }
      });
    }
    contractorState.shellBuilt = true;
  }

  updateContractorsTable(snapshot);
}

function renderMethod(snapshot) {
  if (methodState.rendered || !snapshot.loaded || !snapshot.modelCard) return;
  const host = document.getElementById("method-model-info");
  if (!host) return;

  const mc = snapshot.modelCard;
  host.innerHTML = "";

  const note = document.createElement("p");
  note.textContent = mc.note;
  host.appendChild(note);

  const dl = document.createElement("dl");
  dl.className = "method-meta-list";
  const addMeta = (k, v) => {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.className = "num";
    dd.textContent = v;
    dl.append(dt, dd);
  };
  addMeta("Algorithm", mc.algorithm);
  addMeta(
    "Parameters",
    `n_estimators = ${mc.parameters.n_estimators}, random_state = ${mc.parameters.random_state}, contamination = "${mc.parameters.contamination}"`
  );
  addMeta("Features used", mc.features.join(", "));
  addMeta(
    "Versions",
    `Python ${mc.versions.python}, pandas ${mc.versions.pandas}, numpy ${mc.versions.numpy}, scikit-learn ${mc.versions["scikit-learn"]}`
  );
  addMeta("Run date", mc.runDate);
  addMeta("Scored / excluded", `${mc.totalScored.toLocaleString("en-US")} scored / ${mc.totalExcluded.toLocaleString("en-US")} excluded`);
  host.appendChild(dl);

  const strataScroll = document.createElement("div");
  strataScroll.className = "table-scroll";
  strataScroll.appendChild(
    buildPlainTable(
      [
        { label: "Model stratum", numeric: false },
        { label: "Projects", numeric: true },
        { label: "Confidence note", numeric: false },
      ],
      mc.strata.map((s) => [
        s.name,
        s.n.toLocaleString("en-US"),
        s.lowConfidence
          ? `Low confidence (pooled ${s.minorTypes.length} minor types)`
          : "Individual per-type model",
      ])
    )
  );
  host.appendChild(strataScroll);

  const minor = mc.strata.find((s) => s.lowConfidence);
  if (minor && minor.minorTypes?.length) {
    const det = document.createElement("details");
    det.className = "table-details";
    const sum = document.createElement("summary");
    sum.textContent = `Show the ${minor.minorTypes.length} minor types pooled into "${minor.name}" (${minor.n} projects)`;
    const ul = document.createElement("ul");
    for (const t of minor.minorTypes) {
      const li = document.createElement("li");
      li.textContent = t;
      ul.appendChild(li);
    }
    det.append(sum, ul);
    host.appendChild(det);
  }

  methodState.rendered = true;
}

function upsertBarChart(key, canvasId, config) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === "undefined") return;
  if (!edaState.charts[key]) {
    edaState.charts[key] = new Chart(canvas, config);
  } else {
    const ch = edaState.charts[key];
    ch.data = config.data;
    ch.options = config.options;
    ch.update();
  }
}

function renderEdaCharts(snapshot) {
  if (!snapshot.loaded || !snapshot.summary) return;
  const theme = activeTheme();
  if (edaState.lastTheme === theme) return;
  edaState.lastTheme = theme;

  if (typeof Chart === "undefined") return;
  Chart.defaults.font.family = '"Public Sans", system-ui, -apple-system, sans-serif';
  Chart.defaults.font.size = 14;
  const colors = chartThemeColors(theme);
  const s = snapshot.summary;

  // 1. Variance histogram (log y-axis, extreme tail in Flag red, one direct label)
  const bins = s.varianceHistogram || [];
  const histLabels = bins.map((b) => `${b.lo}%`);
  const histData = bins.map((b) => (b.count > 0 ? b.count : null));
  const histColors = bins.map((b) => (b.lo < -10 || b.lo >= 5 ? colors.flag : colors.water));

  const extremeTailLabelPlugin = {
    id: "extremeTailLabel",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x || !scales.y) return;
      ctx.save();
      ctx.font = '600 14px "Public Sans", system-ui, -apple-system, sans-serif';
      ctx.fillStyle = chart.data.datasets[0].backgroundColor[0];
      ctx.textAlign = "left";
      ctx.fillText("235 extreme projects (< −10% or > +5%)", chartArea.left + 8, chartArea.top + 18);
      ctx.restore();
    },
  };

  upsertBarChart("variance", "eda-variance-chart", {
    type: "bar",
    data: {
      labels: histLabels,
      datasets: [
        {
          label: "Projects",
          data: histData,
          backgroundColor: histColors,
          barPercentage: 1.0,
          categoryPercentage: 1.0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title(items) {
              const b = bins[items[0].dataIndex];
              return `${b.lo}% to ${b.hi}%`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: colors.muted,
            font: { size: 14 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 10,
          },
          grid: { display: false },
        },
        y: {
          type: "logarithmic",
          min: 0.8,
          ticks: {
            color: colors.muted,
            font: { size: 14 },
            callback(v) {
              if ([1, 10, 100, 1000, 10000].includes(v)) return v.toLocaleString("en-US");
              return "";
            },
          },
          grid: { color: colors.grid },
        },
      },
    },
    plugins: [extremeTailLabelPlugin],
  });

  // 2. Projects by type (8 major + pooled Other)
  const majorAndOther = (s.typeStats || [])
    .filter((t) => t.pooled || t.n >= 100)
    .sort((a, b) => Number(a.pooled) - Number(b.pooled) || b.n - a.n);

  const shortType = (name) =>
    name
      .replace("Construction of ", "")
      .replace("Rehabilitation / Major Repair of ", "Rehab: ");

  upsertBarChart("type", "eda-type-chart", {
    type: "bar",
    data: {
      labels: majorAndOther.map((t) => shortType(t.type)),
      datasets: [
        {
          label: "Projects",
          data: majorAndOther.map((t) => t.n),
          backgroundColor: majorAndOther.map((t) => (t.pooled ? colors.muted : colors.water)),
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { color: colors.muted, font: { size: 14 } },
          grid: { color: colors.grid },
        },
        y: {
          ticks: { color: colors.ink, font: { size: 14 } },
          grid: { display: false },
        },
      },
    },
  });

  // 3. Projects by funding year
  const years = (s.yearStats || []).slice().sort((a, b) => a.year - b.year);
  upsertBarChart("year", "eda-year-chart", {
    type: "bar",
    data: {
      labels: years.map((y) => String(y.year)),
      datasets: [
        {
          label: "Projects",
          data: years.map((y) => y.n),
          backgroundColor: colors.water,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          ticks: { color: colors.ink, font: { size: 14 } },
          grid: { display: false },
        },
        y: {
          beginAtZero: true,
          ticks: { color: colors.muted, font: { size: 14 } },
          grid: { color: colors.grid },
        },
      },
    },
  });

  // 4. Projects by region (16 regions)
  const regions = (s.regionStats || []).slice().sort((a, b) => b.n - a.n);
  upsertBarChart("region", "eda-region-chart", {
    type: "bar",
    data: {
      labels: regions.map((r) =>
        r.region
          .replace("National Capital Region", "NCR")
          .replace("Cordillera Administrative Region", "CAR")
      ),
      datasets: [
        {
          label: "Projects",
          data: regions.map((r) => r.n),
          backgroundColor: colors.water,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { color: colors.muted, font: { size: 14 } },
          grid: { color: colors.grid },
        },
        y: {
          ticks: { color: colors.ink, font: { size: 14 } },
          grid: { display: false },
        },
      },
    },
  });

  // 5. Median cost per day by project type (8 major + Other sorted by medianCostPerDay desc)
  const cpdTypes = majorAndOther
    .slice()
    .sort((a, b) => b.medianCostPerDay - a.medianCostPerDay);

  upsertBarChart("cpd", "eda-cpd-chart", {
    type: "bar",
    data: {
      labels: cpdTypes.map((t) => shortType(t.type)),
      datasets: [
        {
          label: "Median cost per day (₱k)",
          data: cpdTypes.map((t) => Math.round(t.medianCostPerDay / 1000)),
          backgroundColor: colors.water,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          beginAtZero: true,
          ticks: {
            color: colors.muted,
            font: { size: 14 },
            callback: (v) => `₱${v}k`,
          },
          grid: { color: colors.grid },
        },
        y: {
          ticks: { color: colors.ink, font: { size: 14 } },
          grid: { display: false },
        },
      },
    },
  });
}

function renderEdaRegionTable(snapshot) {
  const host = document.getElementById("eda-region-table");
  if (!host || !snapshot.loaded || !snapshot.summary?.regionStats) return;

  const cols = [
    { key: "region", label: "Region", numeric: false, defaultDir: "asc" },
    { key: "n", label: "Projects", numeric: true, defaultDir: "desc" },
    { key: "shareOfProjects", label: "Share", numeric: true, defaultDir: "desc" },
    { key: "totalValueBillion", label: "Value (₱B)", numeric: true, defaultDir: "desc" },
    { key: "meanVarPct", label: "Mean var.", numeric: true, defaultDir: "asc" },
    { key: "medianVarPct", label: "Median var.", numeric: true, defaultDir: "asc" },
    { key: "exactPct", label: "Exact ABC", numeric: true, defaultDir: "desc" },
    { key: "overPct", label: "Over ABC", numeric: true, defaultDir: "desc" },
    { key: "extremeCount", label: "Extreme n", numeric: true, defaultDir: "desc" },
    { key: "extremeRatePct", label: "Extreme rate", numeric: true, defaultDir: "desc" },
  ];

  const factor = edaState.sortDir === "asc" ? 1 : -1;
  const rows = [...snapshot.summary.regionStats].sort((a, b) => {
    const av = a[edaState.sortKey];
    const bv = b[edaState.sortKey];
    const cmp = typeof av === "number" ? av - bv : String(av).localeCompare(String(bv));
    if (cmp !== 0) return cmp * factor;
    return a.region.localeCompare(b.region);
  });

  host.innerHTML = "";
  const scroll = document.createElement("div");
  scroll.className = "table-scroll";
  const table = document.createElement("table");
  table.className = "plain-table";

  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const col of cols) {
    const th = document.createElement("th");
    th.scope = "col";
    if (col.numeric) th.className = "is-num";
    const sorted = edaState.sortKey === col.key;
    th.setAttribute(
      "aria-sort",
      sorted ? (edaState.sortDir === "asc" ? "ascending" : "descending") : "none"
    );
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sort-btn";
    const arrow = sorted ? (edaState.sortDir === "asc" ? " ▲" : " ▼") : "";
    btn.textContent = `${col.label}${arrow}`;
    btn.addEventListener("click", () => {
      if (edaState.sortKey === col.key) {
        edaState.sortDir = edaState.sortDir === "asc" ? "desc" : "asc";
      } else {
        edaState.sortKey = col.key;
        edaState.sortDir = col.defaultDir;
      }
      renderEdaRegionTable(getSnapshot());
    });
    th.appendChild(btn);
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (const r of rows) {
    const tr = document.createElement("tr");
    const cells = [
      { text: r.region, num: false },
      { text: r.n.toLocaleString("en-US"), num: true },
      { text: `${r.shareOfProjects.toFixed(1)}%`, num: true },
      { text: `₱${r.totalValueBillion.toFixed(1)}B`, num: true },
      { text: formatSignedPct(r.meanVarPct), num: true },
      { text: formatSignedPct(r.medianVarPct), num: true },
      { text: `${r.exactPct.toFixed(1)}%`, num: true },
      { text: `${r.overPct.toFixed(1)}%`, num: true },
      { text: r.extremeCount.toLocaleString("en-US"), num: true },
      { text: `${r.extremeRatePct.toFixed(1)}%`, num: true },
    ];
    for (const c of cells) {
      const td = document.createElement("td");
      if (c.num) td.className = "is-num";
      td.textContent = c.text;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  scroll.appendChild(table);
  host.appendChild(scroll);
}

function renderEda(snapshot) {
  if (!snapshot.loaded || !snapshot.summary) return;
  renderEdaCharts(snapshot);
  if (!document.getElementById("eda-region-table")?.querySelector("table")) {
    renderEdaRegionTable(snapshot);
  }
}

function renderFigures() {
  if (figuresState.rendered) return;
  const host = document.getElementById("figures-list");
  const dialog = document.getElementById("figure-dialog");
  const dlgImg = document.getElementById("figure-dialog-img");
  const dlgCap = document.getElementById("figure-dialog-caption");
  const dlgClose = document.getElementById("figure-dialog-close");
  if (!host) return;

  host.innerHTML = "";
  for (const fig of PAPER_FIGURES) {
    const article = document.createElement("figure");
    article.className = "figure-entry";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "figure-btn";
    btn.setAttribute("aria-label", `Enlarge ${fig.caption}`);

    const img = document.createElement("img");
    img.src = `assets/figures/${fig.file}`;
    img.alt = fig.caption;
    img.loading = "lazy";
    btn.appendChild(img);

    btn.addEventListener("click", () => {
      if (!dialog || !dlgImg || !dlgCap) return;
      dlgImg.src = `assets/figures/${fig.file}`;
      dlgImg.alt = fig.caption;
      dlgCap.textContent = fig.caption;
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    });

    const cap = document.createElement("figcaption");
    cap.className = "figure-caption";
    cap.textContent = fig.caption;

    const details = document.createElement("details");
    details.className = "table-details";
    const summary = document.createElement("summary");
    summary.textContent = "What it answers, conclusion, and implication";

    const p1 = document.createElement("p");
    p1.textContent = fig.answers;
    const p2 = document.createElement("p");
    p2.textContent = fig.conclusion;
    const p3 = document.createElement("p");
    p3.textContent = fig.implication;

    details.append(summary, p1, p2, p3);
    article.append(btn, cap, details);
    host.appendChild(article);
  }

  if (dialog && dlgClose) {
    dlgClose.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
  }

  figuresState.rendered = true;
}

function render(snapshot) {
  renderSummary(snapshot);
  renderGauge(snapshot.sensitivity, snapshot.flaggedProjects.length);
  if (snapshot.loaded) {
    syncFiltersUI(snapshot);
  }
  renderFlaggedList(snapshot);
  renderDetailPanel(snapshot);
  renderMap(snapshot);
  renderSanity(snapshot);
  renderContractors(snapshot);
  renderMethod(snapshot);
  renderEda(snapshot);
}

document.addEventListener("DOMContentLoaded", () => {
  setupThemeToggle();
  initMap();
  bindControls();
  renderFigures();
  subscribe(render);
  initStore();
});
