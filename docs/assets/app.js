import {
  initStore,
  subscribe,
  setSensitivity,
  setFilter,
  resetFilters,
} from "./state.js";

const THEME_KEY = "dpwh-theme";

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

function render(snapshot) {
  renderSummary(snapshot);
  renderGauge(snapshot.sensitivity, snapshot.flaggedProjects.length);
  if (snapshot.loaded) {
    syncFiltersUI(snapshot);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  setupThemeToggle();
  bindControls();
  subscribe(render);
  initStore();
});
