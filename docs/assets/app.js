import { SHOW_CONTRACTOR } from "./config.js";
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

function render(snapshot) {
  renderSummary(snapshot);
  renderGauge(snapshot.sensitivity, snapshot.flaggedProjects.length);
  if (snapshot.loaded) {
    syncFiltersUI(snapshot);
  }
  renderFlaggedList(snapshot);
  renderDetailPanel(snapshot);
}

document.addEventListener("DOMContentLoaded", () => {
  setupThemeToggle();
  bindControls();
  subscribe(render);
  initStore();
});
