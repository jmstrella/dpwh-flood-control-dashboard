// Shared dashboard state store (plain ES module, no external dependencies).
// Scoring is offline; this module only reads generated JSON and filters in memory.

const DEFAULT_SENSITIVITY = 2.4;

function defaultFilters() {
  return {
    showMode: "all",
    island: "",
    region: "",
    province: "",
    municipality: "",
    type: "",
    fundingYear: "",
    abcStandardOnly: false,
    includeLowConfidence: true,
  };
}

const state = {
  loaded: false,
  detailsLoaded: false,
  error: null,
  sensitivity: DEFAULT_SENSITIVITY,
  filters: defaultFilters(),
  selectedProjectId: null,
  projects: [],
  byId: new Map(),
  excluded: [],
  summary: null,
  modelCard: null,
  options: {
    islands: [],
    regions: [],
    provincesByRegion: new Map(),
    allProvinces: [],
    municipalitiesByProvince: new Map(),
    allMunicipalities: [],
    types: [],
    years: [],
  },
};

const listeners = new Set();

function decodeProjects(payload) {
  const { n, dicts, columns } = payload;
  const rows = new Array(n);
  const byId = new Map();

  const islands = new Set();
  const regions = new Set();
  const allProvinces = new Set();
  const provincesByRegion = new Map();
  const allMunicipalities = new Set();
  const municipalitiesByProvince = new Map();
  const types = new Set();
  const years = new Set();

  for (let i = 0; i < n; i++) {
    const region = dicts.region[columns.region[i]];
    const province = dicts.province[columns.province[i]];
    const island = dicts.island[columns.island[i]];
    const type = dicts.type[columns.type[i]];
    const fundingYear = columns.fundingYear[i];

    const row = {
      ProjectId: columns.ProjectId[i],
      lat: columns.lat[i],
      lon: columns.lon[i],
      region,
      province,
      municipality: dicts.municipality[columns.municipality[i]],
      island,
      type,
      fundingYear,
      abc: columns.abc[i],
      cost: columns.cost[i],
      cvPct: columns.cvPct[i],
      durationDays: columns.durationDays[i],
      costRatio: columns.costRatio[i],
      cpdRel: columns.cpdRel[i],
      scorePctInType: columns.scorePctInType[i],
      costRatioPctInType: columns.costRatioPctInType[i],
      durationPctInType: columns.durationPctInType[i],
      costPctInType: columns.costPctInType[i],
      abcStandard: columns.abcStandard[i],
      lowConfidence: columns.lowConfidence[i],
      contractor: columns.contractor[i].map((idx) => dicts.contractor[idx]),
      contractorRaw: dicts.contractorRaw[columns.contractorRaw[i]],
    };

    rows[i] = row;
    byId.set(row.ProjectId, row);

    islands.add(island);
    regions.add(region);
    allProvinces.add(province);
    if (!provincesByRegion.has(region)) {
      provincesByRegion.set(region, new Set());
    }
    provincesByRegion.get(region).add(province);
    allMunicipalities.add(row.municipality);
    if (!municipalitiesByProvince.has(province)) {
      municipalitiesByProvince.set(province, new Set());
    }
    municipalitiesByProvince.get(province).add(row.municipality);
    types.add(type);
    years.add(fundingYear);
  }

  const sortAlpha = (a, b) => a.localeCompare(b);
  const provMap = new Map();
  for (const [reg, set] of provincesByRegion.entries()) {
    provMap.set(reg, Array.from(set).sort(sortAlpha));
  }
  const muniMap = new Map();
  for (const [prov, set] of municipalitiesByProvince.entries()) {
    muniMap.set(prov, Array.from(set).sort(sortAlpha));
  }

  state.projects = rows;
  state.byId = byId;
  state.options = {
    islands: Array.from(islands).sort(sortAlpha),
    regions: Array.from(regions).sort(sortAlpha),
    provincesByRegion: provMap,
    allProvinces: Array.from(allProvinces).sort(sortAlpha),
    municipalitiesByProvince: muniMap,
    allMunicipalities: Array.from(allMunicipalities).sort(sortAlpha),
    types: Array.from(types).sort(sortAlpha),
    years: Array.from(years).sort((a, b) => a - b),
  };
}

export function getCutoff(sensitivity = state.sensitivity) {
  return Math.round((100 - sensitivity) * 10) / 10;
}

export function isFlagged(project, sensitivity = state.sensitivity) {
  return project.scorePctInType >= getCutoff(sensitivity);
}

export function matchesFilters(project, filters = state.filters) {
  if (!filters.includeLowConfidence && project.lowConfidence) return false;
  if (filters.abcStandardOnly && !project.abcStandard) return false;
  if (filters.island && project.island !== filters.island) return false;
  if (filters.region && project.region !== filters.region) return false;
  if (filters.province && project.province !== filters.province) return false;
  if (filters.municipality && project.municipality !== filters.municipality) return false;
  if (filters.type && project.type !== filters.type) return false;
  if (filters.fundingYear !== "" && project.fundingYear !== Number(filters.fundingYear)) {
    return false;
  }
  return true;
}

export function getSnapshot() {
  const filteredProjects = state.projects.filter((p) => matchesFilters(p, state.filters));
  const cutoff = getCutoff(state.sensitivity);
  const flaggedProjects = filteredProjects.filter((p) => p.scorePctInType >= cutoff);
  let visibleProjects = filteredProjects;
  if (state.filters.showMode === "flagged") {
    visibleProjects = flaggedProjects;
  } else if (state.filters.showMode === "unflagged") {
    visibleProjects = filteredProjects.filter((p) => p.scorePctInType < cutoff);
  }
  const selectedProject = state.selectedProjectId
    ? state.byId.get(state.selectedProjectId) || null
    : null;

  return {
    loaded: state.loaded,
    detailsLoaded: state.detailsLoaded,
    error: state.error,
    sensitivity: state.sensitivity,
    cutoff,
    filters: { ...state.filters },
    selectedProjectId: state.selectedProjectId,
    selectedProject,
    totalCount: state.projects.length,
    allProjects: state.projects,
    filteredProjects,
    visibleProjects,
    flaggedProjects,
    excluded: state.excluded,
    summary: state.summary,
    modelCard: state.modelCard,
    options: state.options,
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  const snapshot = getSnapshot();
  for (const fn of listeners) {
    fn(snapshot);
  }
}

export function setSensitivity(value) {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return;
  const clamped = Math.min(3, Math.max(1, Math.round(parsed * 10) / 10));
  if (clamped === state.sensitivity) return;
  state.sensitivity = clamped;
  notify();
}

export function setFilter(key, value) {
  if (!(key in state.filters)) return;
  const next = { ...state.filters, [key]: value };

  // Keep province dependent on region, and municipality dependent on province.
  if (key === "region") {
    if (!value) {
      next.province = "";
      next.municipality = "";
    } else {
      const validProvinces = state.options.provincesByRegion.get(value) || [];
      if (!validProvinces.includes(next.province)) {
        next.province = "";
        next.municipality = "";
      }
    }
  } else if (key === "province") {
    if (!value) {
      next.municipality = "";
    } else {
      const validMunis = state.options.municipalitiesByProvince.get(value) || [];
      if (!validMunis.includes(next.municipality)) {
        next.municipality = "";
      }
    }
  }

  state.filters = next;
  notify();
}

export function resetFilters() {
  state.sensitivity = DEFAULT_SENSITIVITY;
  state.filters = defaultFilters();
  notify();
}

export function selectProject(projectId) {
  const nextId = projectId || null;
  if (nextId === state.selectedProjectId) return;
  state.selectedProjectId = nextId;
  notify();
}

export async function initStore() {
  if (state.loaded) return getSnapshot();
  try {
    const [projectsRes, excludedRes, summaryRes, modelCardRes] = await Promise.all([
      fetch("data/projects.json"),
      fetch("data/excluded.json"),
      fetch("data/summary.json"),
      fetch("data/model_card.json"),
    ]);

    if (!projectsRes.ok || !excludedRes.ok || !summaryRes.ok || !modelCardRes.ok) {
      throw new Error("Failed to load required JSON data files.");
    }

    const [projectsJson, excludedJson, summaryText, modelCardJson] = await Promise.all([
      projectsRes.json(),
      excludedRes.json(),
      summaryRes.text(),
      modelCardRes.json(),
    ]);
    // Guard against Python-emitted NaN in stdVarPct for singleton minor types (n = 1).
    const summaryJson = JSON.parse(summaryText.replace(/:\s*NaN\b/g, ": null"));

    decodeProjects(projectsJson);
    state.excluded = Array.isArray(excludedJson.projects) ? excludedJson.projects : [];
    state.summary = summaryJson;
    state.modelCard = modelCardJson;
    state.loaded = true;
    state.error = null;
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  notify();
  if (state.loaded && !state.detailsLoaded) {
    setTimeout(() => {
      loadDetailsLazy();
    }, 0);
  }
  return getSnapshot();
}

export async function loadDetailsLazy() {
  if (state.detailsLoaded) return;
  try {
    const res = await fetch("data/details.json");
    if (!res.ok) return;
    const payload = await res.json();
    const { dicts, columns } = payload;
    const offices = dicts?.DistrictEngineeringOffice || [];
    const n = Math.min(state.projects.length, payload.n || 0);
    for (let i = 0; i < n; i++) {
      const p = state.projects[i];
      p.projectName = columns.ProjectName[i];
      p.office = offices[columns.DistrictEngineeringOffice[i]];
      p.startDate = columns.StartDate[i];
      p.completionDate = columns.ActualCompletionDate[i];
    }
    state.detailsLoaded = true;
    notify();
  } catch {
    // Keep core map functional even if optional details fail to load.
  }
}
