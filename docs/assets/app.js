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
  [5.7, 117.0],
  [20.6, 126.7],
];
const CARTO_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

const mapState = {
  map: null,
  tileLayer: null,
  tileTheme: null,
  canvasRenderer: null,
  allScoredGroup: null,
  flaggedCluster: null,
  excludedGroup: null,
  selectionRing: null,
  baseLayersBuilt: false,
  lastFlaggedSignature: "",
  lastSelectedId: null,
  showAllScored: true,
  showExcluded: false,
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
    filters.island ||
      filters.region ||
      filters.province ||
      filters.type ||
      filters.fundingYear !== "" ||
      filters.abcStandardOnly ||
      !filters.includeLowConfidence
  );
}

function renderSummary(snapshot) {
  const el = document.getElementById("dashboard-summary");
  if (!el) return;
  if (snapshot.error) {
    el.textContent = `Could not load dashboard data: ${snapshot.error}`;
    return;
  }
  if (!snapshot.loaded) {
    el.textContent = "Loading project scores…";
    return;
  }

  const flaggedN = snapshot.flaggedProjects.length.toLocaleString();
  const totalN = snapshot.totalCount.toLocaleString();
  const t = snapshot.sensitivity.toFixed(1);

  if (hasActiveFilters(snapshot.filters)) {
    const filteredN = snapshot.filteredProjects.length.toLocaleString();
    el.textContent = `${flaggedN} of ${totalN} projects are flagged at ${t}% per project type (within ${filteredN} matching current filters).`;
  } else {
    el.textContent = `${flaggedN} of ${totalN} projects are flagged at ${t}% per project type.`;
  }
}

function syncFiltersUI(snapshot) {
  const { options, filters } = snapshot;

  const islandEl = document.getElementById("filter-island");
  const regionEl = document.getElementById("filter-region");
  const provinceEl = document.getElementById("filter-province");
  const typeEl = document.getElementById("filter-type");
  const yearEl = document.getElementById("filter-year");
  const abcEl = document.getElementById("filter-abc-standard");
  const lowConfEl = document.getElementById("filter-low-confidence");

  if (islandEl && islandEl.options.length <= 1 && options.islands.length) {
    populateSelect(islandEl, options.islands, "All islands");
  }
  if (regionEl && regionEl.options.length <= 1 && options.regions.length) {
    populateSelect(regionEl, options.regions, "All regions");
  }
  if (typeEl && typeEl.options.length <= 1 && options.types.length) {
    populateSelect(typeEl, options.types, "All project types");
  }
  if (yearEl && yearEl.options.length <= 1 && options.years.length) {
    populateSelect(yearEl, options.years, "All years");
  }

  if (provinceEl && options.allProvinces.length) {
    const provList = filters.region
      ? options.provincesByRegion.get(filters.region) || []
      : options.allProvinces;
    populateSelect(provinceEl, provList, "All provinces");
  }

  if (islandEl) islandEl.value = filters.island;
  if (regionEl) regionEl.value = filters.region;
  if (provinceEl) provinceEl.value = filters.province;
  if (typeEl) typeEl.value = filters.type;
  if (yearEl) yearEl.value = filters.fundingYear;
  if (abcEl) abcEl.checked = filters.abcStandardOnly;
  if (lowConfEl) lowConfEl.checked = filters.includeLowConfidence;
}

function bindControls() {
  const slider = document.getElementById("sensitivity-slider");
  if (slider) {
    slider.addEventListener("input", (e) => setSensitivity(e.target.value));
    slider.addEventListener("change", (e) => setSensitivity(e.target.value));
  }

  const bindSelect = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", (e) => setFilter(key, e.target.value));
  };
  bindSelect("filter-island", "island");
  bindSelect("filter-region", "region");
  bindSelect("filter-province", "province");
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

    const selectRow = () => selectProject(p.ProjectId);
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

  if (!snapshot.loaded) {
    panel.innerHTML = `<p class="placeholder-note">Select a project from the flagged list or map to inspect its statistical comparison.</p>`;
    return;
  }

  const p = snapshot.selectedProject;
  if (!p) {
    panel.innerHTML = `<p class="placeholder-note">Select a project from the flagged list or map to inspect its statistical comparison.</p>`;
    return;
  }

  panel.innerHTML = "";

  const header = document.createElement("div");
  header.className = "detail-header";
  const title = document.createElement("h2");
  title.className = "num";
  title.textContent = `Project ${p.ProjectId}`;
  header.appendChild(title);

  if (p.scorePctInType >= snapshot.cutoff) {
    header.appendChild(makeTag("flagged", "flag"));
  }
  panel.appendChild(header);

  const dl = document.createElement("dl");
  dl.className = "detail-dl";

  const addFact = (term, val, numeric = false, extraNote = "") => {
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

  addFact("Project ID", p.ProjectId, true);
  addFact("Region", p.region);
  addFact("Province", p.province);
  addFact("Municipality", p.municipality);
  addFact("Project type", p.type);
  addFact("Funding year", p.fundingYear, true);
  addFact("ABC", formatPesos(p.abc), true);
  addFact("Contract cost", formatPesos(p.cost), true);
  addFact("Cost variance %", formatSignedPct(p.cvPct), true);
  addFact("Duration", `${p.durationDays.toLocaleString("en-US")} days`, true);

  if (SHOW_CONTRACTOR) {
    addFact(
      "Contractor (as listed in the data)",
      p.contractorRaw,
      false,
      "Contractor names are not entity-resolved; aliases and joint ventures appear as listed."
    );
  }
  panel.appendChild(dl);

  const compare = document.createElement("div");
  compare.className = "detail-compare";

  const compHeading = document.createElement("h3");
  compHeading.textContent = `How this project compares with other ${p.type} projects`;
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

  const caveat = document.createElement("p");
  caveat.className = "detail-caveat";
  caveat.textContent = CAVEAT_TEXT;
  panel.appendChild(caveat);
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
    };
  }
  return {
    flag: "#c53030",
    stroke: "#13222C",
    neutral: "#a0aec0",
    water: "#2b6cb0",
  };
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function updateMapTheme() {
  if (!mapState.map || typeof L === "undefined") return;
  const theme = activeTheme();
  if (mapState.tileTheme !== theme) {
    if (mapState.tileLayer) {
      mapState.map.removeLayer(mapState.tileLayer);
    }
    const stylePath = theme === "dark" ? "dark_all" : "light_all";
    const keyQuery = CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : "";
    mapState.tileLayer = L.tileLayer(
      `https://{s}.basemaps.cartocdn.com/${stylePath}/{z}/{x}/{y}{r}.png${keyQuery}`,
      {
        attribution: CARTO_ATTR,
        subdomains: "abcd",
        maxZoom: 19,
      }
    ).addTo(mapState.map);
    mapState.tileTheme = theme;
  }

  const colors = mapColors(theme);
  if (mapState.allScoredGroup) {
    mapState.allScoredGroup.eachLayer((layer) => {
      layer.setStyle({ fillColor: colors.neutral });
    });
  }
  if (mapState.excludedGroup) {
    mapState.excludedGroup.eachLayer((layer) => {
      layer.setStyle({ color: colors.neutral });
    });
  }

  // Force flagged marker re-styling on theme change if data already loaded.
  mapState.lastFlaggedSignature = "";
  const snap = getSnapshot();
  if (snap.loaded) {
    renderMapFlaggedLayer(snap);
    renderMapSelection(snap, false);
  }
}

function initMap() {
  const el = document.getElementById("map-canvas");
  if (!el) return;
  if (typeof L === "undefined" || typeof L.markerClusterGroup !== "function") {
    el.innerHTML = `<p class="placeholder-note">Map library could not be loaded.</p>`;
    return;
  }

  const map = L.map(el, { preferCanvas: false, minZoom: 4, maxZoom: 19 });
  map.fitBounds(PH_BOUNDS, { padding: [16, 16] });

  mapState.map = map;
  mapState.canvasRenderer = L.canvas({ padding: 0.5 });
  mapState.allScoredGroup = L.layerGroup();
  mapState.excludedGroup = L.layerGroup();
  mapState.flaggedCluster = L.markerClusterGroup({
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    maxClusterRadius: 45,
    iconCreateFunction(cluster) {
      return L.divIcon({
        html: `<span>${cluster.getChildCount()}</span>`,
        className: "flag-cluster",
        iconSize: L.point(32, 32),
      });
    },
  });

  updateMapTheme();
  if (mapState.showAllScored) mapState.allScoredGroup.addTo(map);
  mapState.flaggedCluster.addTo(map);
  if (mapState.showExcluded) mapState.excludedGroup.addTo(map);

  const toggleAll = document.getElementById("toggle-all-scored");
  if (toggleAll) {
    toggleAll.addEventListener("change", (e) => {
      mapState.showAllScored = e.target.checked;
      if (mapState.showAllScored) {
        mapState.allScoredGroup.addTo(map);
      } else {
        map.removeLayer(mapState.allScoredGroup);
      }
    });
  }

  const toggleExcluded = document.getElementById("toggle-excluded");
  if (toggleExcluded) {
    toggleExcluded.addEventListener("change", (e) => {
      mapState.showExcluded = e.target.checked;
      if (mapState.showExcluded) {
        mapState.excludedGroup.addTo(map);
      } else {
        map.removeLayer(mapState.excludedGroup);
      }
    });
  }
}

function buildStaticMapLayers(snapshot) {
  if (!mapState.map || mapState.baseLayersBuilt) return;
  const colors = mapColors(activeTheme());

  const scoredPayload = snapshot.allProjects || [];
  const scoredMarkers = new Array(scoredPayload.length);
  for (let i = 0; i < scoredPayload.length; i++) {
    const p = scoredPayload[i];
    const m = L.circleMarker([p.lat, p.lon], {
      renderer: mapState.canvasRenderer,
      radius: 3,
      stroke: false,
      fill: true,
      fillColor: colors.neutral,
      fillOpacity: 0.3,
    });
    m.bindTooltip(tooltipHtml(p.ProjectId, p.type), { direction: "top" });
    m.on("click", () => selectProject(p.ProjectId));
    scoredMarkers[i] = m;
  }
  for (const m of scoredMarkers) {
    mapState.allScoredGroup.addLayer(m);
  }

  for (const ex of snapshot.excluded || []) {
    if (ex.lat == null || ex.lon == null) continue;
    const m = L.circleMarker([ex.lat, ex.lon], {
      radius: 5,
      fill: false,
      fillOpacity: 0,
      color: colors.neutral,
      weight: 1.5,
      opacity: 0.85,
    });
    m.bindTooltip(tooltipHtml(ex.ProjectId, ex.type), { direction: "top" });
    m.bindPopup("No ABC available. Not scored (clustered contract or MYCA).");
    mapState.excludedGroup.addLayer(m);
  }

  mapState.baseLayersBuilt = true;
}

function renderMapFlaggedLayer(snapshot) {
  if (!mapState.map || !mapState.flaggedCluster) return;
  const sig = `${activeTheme()}|${snapshot.sensitivity}|${JSON.stringify(snapshot.filters)}`;
  if (sig === mapState.lastFlaggedSignature) return;
  mapState.lastFlaggedSignature = sig;

  const colors = mapColors(activeTheme());
  const flagged = snapshot.flaggedProjects;
  const markers = new Array(flagged.length);
  for (let i = 0; i < flagged.length; i++) {
    const p = flagged[i];
    const m = L.circleMarker([p.lat, p.lon], {
      radius: 7,
      fillColor: colors.flag,
      fillOpacity: 0.88,
      color: colors.stroke,
      weight: p.lowConfidence ? 2.5 : 1.5,
      dashArray: p.lowConfidence ? "4 3" : null,
    });
    m.bindTooltip(tooltipHtml(p.ProjectId, p.type), { direction: "top" });
    m.on("click", () => selectProject(p.ProjectId));
    markers[i] = m;
  }

  mapState.flaggedCluster.clearLayers();
  if (markers.length) {
    mapState.flaggedCluster.addLayers(markers);
  }
}

function renderMapSelection(snapshot, allowFly) {
  if (!mapState.map) return;
  const p = snapshot.selectedProject;
  const nextId = p ? p.ProjectId : null;
  const idChanged = nextId !== mapState.lastSelectedId;
  mapState.lastSelectedId = nextId;

  if (mapState.selectionRing) {
    mapState.map.removeLayer(mapState.selectionRing);
    mapState.selectionRing = null;
  }

  if (!p) return;

  const colors = mapColors(activeTheme());
  mapState.selectionRing = L.circleMarker([p.lat, p.lon], {
    radius: 12,
    fill: false,
    fillOpacity: 0,
    color: colors.water,
    weight: 3,
    interactive: false,
  }).addTo(mapState.map);

  if (allowFly && idChanged) {
    const targetZoom = Math.max(mapState.map.getZoom(), 11);
    mapState.map.flyTo([p.lat, p.lon], targetZoom, {
      animate: !prefersReducedMotion(),
      duration: 0.45,
    });
  }
}

function renderMap(snapshot) {
  if (!mapState.map || !snapshot.loaded) return;
  buildStaticMapLayers(snapshot);
  renderMapFlaggedLayer(snapshot);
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
}

document.addEventListener("DOMContentLoaded", () => {
  setupThemeToggle();
  initMap();
  bindControls();
  subscribe(render);
  initStore();
});
