"""Build scored project flags and model outputs from the DPWH flood-control CSVs.

Implements the exact stratified Isolation Forest plan in AGENTS.md Section 7b
and paper/paper.md Section 8. Never tunes parameters or invents data.

Inputs:
    data/raw/dpwh_flood_control_cleaned.csv
    data/raw/dpwh_flood_control_projects.csv

Outputs:
    docs/data/projects.json
    docs/data/excluded.json
    docs/data/model_card.json
    docs/data/summary.json (adds "flags" block, preserves all existing keys)
"""

from __future__ import annotations

import hashlib
import json
import platform
import re
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import IsolationForest

BASE = Path(__file__).resolve().parent.parent
CLEAN_CSV = BASE / "data" / "raw" / "dpwh_flood_control_cleaned.csv"
RAW_CSV = BASE / "data" / "raw" / "dpwh_flood_control_projects.csv"
DATA_DIR = BASE / "docs" / "data"
PROJECTS_OUT = DATA_DIR / "projects.json"
DETAILS_OUT = DATA_DIR / "details.json"
EXCLUDED_OUT = DATA_DIR / "excluded.json"
MODEL_CARD_OUT = DATA_DIR / "model_card.json"
SUMMARY_PATH = DATA_DIR / "summary.json"

MINOR_TYPE_THRESHOLD = 100
OTHER_LABEL = "Other (10 minor types)"
FEATURES = ["cost_ratio", "log_cost", "log_duration", "cpd_rel"]
N_ESTIMATORS = 300
RANDOM_STATE = 42
CONTAMINATION = "auto"
ABC_STANDARD_VALUES = (49_000_000, 96_500_000)
SENSITIVITIES = (1.0, 2.4, 3.0)

EXPECTED_TOTAL = 9698
EXPECTED_STRATA = {
    "Construction of Flood Mitigation Structure": 6253,
    "Construction of Slope Protection Structure": 737,
    "Construction of Revetment": 731,
    "Construction of Drainage Structure": 664,
    "Rehabilitation / Major Repair of Flood Control Structure": 628,
    "Construction of Dike": 224,
    "Rehabilitation / Major Repair of Drainage Structure": 214,
    "Construction of Flood Mitigation Facility": 169,
    OTHER_LABEL: 78,
}
EXPECTED_EXCLUDED = 157
EXPECTED_CLUSTERED = 129
EXPECTED_MYCA = 28

# Strips "(FORMERLY ...)", "(FOR. ...)", "(FOR: ...)", "(FOR ...)", "(FOR; ...)",
# "(FORM. ...)", "(FORMER: ...)", "(FORMELY: ...)", "(PREVIOUSL...)", truncated
# "(FOR"/"(FORME", or unparenthesized "FORMERLY..." up to the end of the segment.
_FORMERLY_PAREN_RE = re.compile(
    r"\s*,?\s*\(\s*(?:form(?:erly|ely|er|e|\.|(?=:))|for(?:[:.;\s]|$)|previousl\w*)[\s\S]*$",
    re.IGNORECASE,
)
_FORMERLY_BARE_RE = re.compile(r"\s*,?\s*\bformerly[\s\S]*$", re.IGNORECASE)


def fail(msg: str) -> None:
    print(msg, file=sys.stderr)
    sys.exit(1)


def load_inputs() -> tuple[pd.DataFrame, pd.DataFrame]:
    missing = [p for p in (CLEAN_CSV, RAW_CSV) if not p.is_file()]
    if missing:
        paths = ", ".join(str(p) for p in missing)
        fail(
            f"STOP: Missing input CSV(s): {paths}.\n"
            "Provide both CSVs in data/raw/. Never create fake data."
        )
    return pd.read_csv(CLEAN_CSV), pd.read_csv(RAW_CSV)


def standardize_contractor(raw_name: str) -> list[str]:
    """Split '/' joint ventures and strip 'FORMERLY ...' / 'FOR. ...' tags."""
    if not isinstance(raw_name, str) or not raw_name.strip():
        return []
    out: list[str] = []
    for part in raw_name.split("/"):
        cleaned = _FORMERLY_PAREN_RE.sub("", part)
        cleaned = _FORMERLY_BARE_RE.sub("", cleaned)
        cleaned = cleaned.strip().rstrip(",").strip()
        if cleaned:
            out.append(cleaned)
    return out


def prepare_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute core features and STOP if any invalid duration, NaN, or inf exists."""
    work = df.copy()
    work["cost_ratio"] = work["ContractCost"] / work["ApprovedBudgetForContract"]
    work["log_cost"] = np.log(work["ContractCost"])
    work["log_duration"] = np.log(work["ProjectDurationDays"])
    work["cpd"] = work["ContractCost"] / work["ProjectDurationDays"]
    type_median_cpd = work.groupby("TypeOfWork")["cpd"].transform("median")
    work["cpd_rel"] = work["cpd"] / type_median_cpd

    dur_le_zero = int((work["ProjectDurationDays"] <= 0).sum())
    nan_counts = {col: int(work[col].isna().sum()) for col in FEATURES}
    inf_counts = {col: int(np.isinf(work[col]).sum()) for col in FEATURES}

    print("Feature pre-check:")
    print(f"  ProjectDurationDays <= 0: {dur_le_zero}")
    for col in FEATURES:
        print(f"  {col}: NaN={nan_counts[col]}, inf={inf_counts[col]}")

    if dur_le_zero > 0 or any(nan_counts.values()) or any(inf_counts.values()):
        fail(
            "STOP: Invalid duration (<= 0), NaN, or infinite feature values detected. "
            "Do not clip, drop, or fill silently."
        )
    return work


def assign_strata(df: pd.DataFrame) -> pd.DataFrame:
    """Assign each project to its TypeOfWork stratum or pooled 'Other' stratum."""
    work = df.copy()
    counts = work["TypeOfWork"].value_counts()
    major_types = set(counts[counts >= MINOR_TYPE_THRESHOLD].index)
    work["stratum"] = np.where(
        work["TypeOfWork"].isin(major_types), work["TypeOfWork"], OTHER_LABEL
    )
    work["lowConfidence"] = ~work["TypeOfWork"].isin(major_types)
    return work


def score_strata(df: pd.DataFrame) -> pd.DataFrame:
    """Fit one IsolationForest per stratum and compute within-stratum percentiles."""
    work = df.copy()
    work["scorePctInType"] = np.nan
    work["costRatioPctInType"] = np.nan
    work["durationPctInType"] = np.nan
    work["costPctInType"] = np.nan

    for stratum, idx in work.groupby("stratum", sort=False).groups.items():
        sub = work.loc[idx]
        X = sub[FEATURES].to_numpy(dtype=float)

        model = IsolationForest(
            n_estimators=N_ESTIMATORS,
            random_state=RANDOM_STATE,
            contamination=CONTAMINATION,
        )
        model.fit(X)
        # Higher = more unusual (decision_function gives lower values for anomalies).
        raw_anomaly = -model.decision_function(X)

        if np.isnan(raw_anomaly).any() or np.std(raw_anomaly) == 0:
            fail(f"STOP: Odd model output in stratum {stratum!r} (NaN or zero variance).")

        work.loc[idx, "scorePctInType"] = (
            pd.Series(raw_anomaly, index=idx).rank(pct=True, method="average") * 100.0
        ).round(1)
        work.loc[idx, "costRatioPctInType"] = (
            sub["cost_ratio"].rank(pct=True, method="average") * 100.0
        ).round(1)
        work.loc[idx, "durationPctInType"] = (
            sub["ProjectDurationDays"].rank(pct=True, method="average") * 100.0
        ).round(1)
        work.loc[idx, "costPctInType"] = (
            sub["ContractCost"].rank(pct=True, method="average") * 100.0
        ).round(1)

    return work


def build_projects_payload(df: pd.DataFrame) -> dict:
    """Encode 9,698 scored rows into columnar arrays with dictionary-encoded strings."""
    dict_cols = [
        ("region", "Region"),
        ("province", "Province"),
        ("municipality", "Municipality"),
        ("island", "MainIsland"),
        ("type", "TypeOfWork"),
        ("contractorRaw", "Contractor"),
    ]

    dicts: dict[str, list[str]] = {}
    encoded_cols: dict[str, list] = {}

    for out_key, src_col in dict_cols:
        vals = df[src_col].astype(str).tolist()
        vocab = sorted(set(vals))
        lookup = {v: i for i, v in enumerate(vocab)}
        dicts[out_key] = vocab
        encoded_cols[out_key] = [lookup[v] for v in vals]

    # Standardized contractor lists share a dictionary of unique normalized names.
    contractor_lists = [standardize_contractor(v) for v in df["Contractor"].astype(str)]
    contractor_vocab = sorted({name for names in contractor_lists for name in names})
    contractor_lookup = {name: i for i, name in enumerate(contractor_vocab)}
    dicts["contractor"] = contractor_vocab
    encoded_cols["contractor"] = [
        [contractor_lookup[name] for name in names] for names in contractor_lists
    ]

    abc_vals = df["ApprovedBudgetForContract"]
    abc_standard = abc_vals.isin(ABC_STANDARD_VALUES).tolist()

    columns = {
        "ProjectId": df["ProjectId"].astype(str).tolist(),
        "lat": [round(float(x), 5) for x in df["ProjectLatitude"]],
        "lon": [round(float(x), 5) for x in df["ProjectLongitude"]],
        "region": encoded_cols["region"],
        "province": encoded_cols["province"],
        "municipality": encoded_cols["municipality"],
        "island": encoded_cols["island"],
        "type": encoded_cols["type"],
        "fundingYear": [int(x) for x in df["FundingYear"]],
        "abc": [round(float(x), 2) for x in df["ApprovedBudgetForContract"]],
        "cost": [round(float(x), 2) for x in df["ContractCost"]],
        "cvPct": [round(float(x), 2) for x in df["CostVariancePct"]],
        "durationDays": [int(x) for x in df["ProjectDurationDays"]],
        "costRatio": [round(float(x), 6) for x in df["cost_ratio"]],
        "cpdRel": [round(float(x), 4) for x in df["cpd_rel"]],
        "scorePctInType": [round(float(x), 1) for x in df["scorePctInType"]],
        "costRatioPctInType": [round(float(x), 1) for x in df["costRatioPctInType"]],
        "durationPctInType": [round(float(x), 1) for x in df["durationPctInType"]],
        "costPctInType": [round(float(x), 1) for x in df["costPctInType"]],
        "abcStandard": [bool(x) for x in abc_standard],
        "lowConfidence": [bool(x) for x in df["lowConfidence"]],
        "contractor": encoded_cols["contractor"],
        "contractorRaw": encoded_cols["contractorRaw"],
    }

    return {
        "n": int(len(df)),
        "dicts": dicts,
        "columns": columns,
    }


def build_excluded_payload(raw: pd.DataFrame) -> dict:
    """Extract the 157 raw rows with non-numeric ApprovedBudgetForContract."""
    abc_num = pd.to_numeric(raw["ApprovedBudgetForContract"], errors="coerce")
    bad = raw[abc_num.isna()].copy()

    missing_coords = int(
        (bad["ProjectLatitude"].isna() | bad["ProjectLongitude"].isna()).sum()
    )
    if missing_coords > 0:
        print(f"Note: {missing_coords} excluded rows are missing lat/lon in raw CSV.")

    projects: list[dict] = []
    clustered_n = 0
    myca_n = 0

    for _, row in bad.iterrows():
        text = str(row["ApprovedBudgetForContract"]).strip()
        if text.startswith("Clustered"):
            reason = "Clustered"
            clustered_n += 1
        elif text.startswith("MYCA"):
            reason = "MYCA"
            myca_n += 1
        else:
            fail(f"STOP: Unexpected non-numeric ABC prefix: {text[:40]!r}")

        lat = (
            None
            if pd.isna(row["ProjectLatitude"])
            else round(float(row["ProjectLatitude"]), 5)
        )
        lon = (
            None
            if pd.isna(row["ProjectLongitude"])
            else round(float(row["ProjectLongitude"]), 5)
        )
        projects.append(
            {
                "ProjectId": str(row["ProjectId"]),
                "lat": lat,
                "lon": lon,
                "region": str(row["Region"]),
                "province": str(row["Province"]),
                "type": str(row["TypeOfWork"]),
                "reason": reason,
            }
        )

    return {
        "count": int(len(projects)),
        "countsByReason": {
            "Clustered": clustered_n,
            "MYCA": myca_n,
        },
        "missingCoordsCount": missing_coords,
        "projects": projects,
    }


def build_model_card(df: pd.DataFrame, excluded: dict) -> dict:
    """Build docs/data/model_card.json documenting exact settings and strata."""
    minor_types = sorted(
        df.loc[df["lowConfidence"], "TypeOfWork"].unique().tolist()
    )
    strata_counts = df.groupby("stratum")["ProjectId"].count().to_dict()
    ordered_strata = sorted(
        strata_counts.items(),
        key=lambda kv: (kv[0] == OTHER_LABEL, -kv[1], kv[0]),
    )
    strata_list = []
    for name, count in ordered_strata:
        entry: dict = {
            "name": name,
            "n": int(count),
            "lowConfidence": name == OTHER_LABEL,
        }
        if name == OTHER_LABEL:
            entry["minorTypes"] = minor_types
        strata_list.append(entry)

    return {
        "algorithm": "IsolationForest",
        "note": (
            "Prototype scoring following paper Section 8; "
            "not reported in the paper; no ground-truth labels exist."
        ),
        "parameters": {
            "n_estimators": N_ESTIMATORS,
            "random_state": RANDOM_STATE,
            "contamination": CONTAMINATION,
        },
        "seed": RANDOM_STATE,
        "runDate": date.today().isoformat(),
        "versions": {
            "python": platform.python_version(),
            "pandas": pd.__version__,
            "numpy": np.__version__,
            "scikit-learn": sklearn.__version__,
        },
        "features": FEATURES,
        "contextOnly": [
            "Region",
            "Province",
            "Municipality",
            "MainIsland",
            "ProjectLatitude",
            "ProjectLongitude",
            "FundingYear",
        ],
        "excludedFeatures": [
            "Contractor",
            "ContractorCount",
            "FundingYear",
            "ProjectId",
            "ContractId",
            "ProjectName",
            "LegislativeDistrict",
            "ProvincialCapital",
            "ProvincialCapitalLatitude",
            "ProvincialCapitalLongitude",
            "CostVariance",
        ],
        "sensitivityRange": {
            "min": 1.0,
            "max": 3.0,
            "step": 0.1,
            "default": 2.4,
        },
        "flagRule": "scorePctInType >= 100 - t",
        "abcStandardValues": list(ABC_STANDARD_VALUES),
        "totalScored": int(len(df)),
        "totalExcluded": int(excluded["count"]),
        "strata": strata_list,
    }


def build_flags_summary(df: pd.DataFrame) -> dict:
    """Compute per-type and per-region flag counts/shares at t=1, 2.4, 3 and extreme overlap."""
    n_total = len(df)
    extreme = (df["CostVariancePct"] < -10) | (df["CostVariancePct"] > 5)
    thresholds: dict[str, dict] = {}

    for t in SENSITIVITIES:
        key = "1" if t == 1.0 else ("3" if t == 3.0 else str(t))
        cutoff = round(100.0 - t, 1)
        flagged = df["scorePctInType"] >= cutoff
        total_flagged = int(flagged.sum())

        by_type = []
        for stratum, g in df.groupby("stratum", sort=False):
            n = len(g)
            f_n = int(flagged.loc[g.index].sum())
            by_type.append(
                {
                    "type": stratum,
                    "n": int(n),
                    "flagged": f_n,
                    "flagRatePct": float(f_n / n * 100) if n else 0.0,
                    "shareOfFlagsPct": (
                        float(f_n / total_flagged * 100) if total_flagged else 0.0
                    ),
                    "shareOfProjectsPct": float(n / n_total * 100),
                    "lowConfidence": stratum == OTHER_LABEL,
                }
            )
        by_type.sort(key=lambda r: (r["lowConfidence"], -r["n"], r["type"]))

        by_region = []
        for region, g in df.groupby("Region", sort=True):
            n = len(g)
            f_n = int(flagged.loc[g.index].sum())
            by_region.append(
                {
                    "region": region,
                    "n": int(n),
                    "flagged": f_n,
                    "flagRatePct": float(f_n / n * 100) if n else 0.0,
                    "shareOfFlagsPct": (
                        float(f_n / total_flagged * 100) if total_flagged else 0.0
                    ),
                    "shareOfProjectsPct": float(n / n_total * 100),
                }
            )
        by_region.sort(key=lambda r: -r["n"])

        thresholds[key] = {
            "t": t,
            "cutoff": cutoff,
            "totalFlagged": total_flagged,
            "flagRatePct": float(total_flagged / n_total * 100),
            "byType": by_type,
            "byRegion": by_region,
        }

    cutoff_24 = round(100.0 - 2.4, 1)
    flagged_24 = df["scorePctInType"] >= cutoff_24
    both = int((flagged_24 & extreme).sum())
    flagged_only = int((flagged_24 & ~extreme).sum())
    extreme_only = int((~flagged_24 & extreme).sum())

    return {
        "thresholds": thresholds,
        "extremeOverlapAt2_4": {
            "extremeTotal": int(extreme.sum()),
            "flaggedTotal": int(flagged_24.sum()),
            "flaggedAndExtreme": both,
            "flaggedOnly": flagged_only,
            "extremeOnly": extreme_only,
        },
    }


def verify(df: pd.DataFrame, excluded: dict) -> None:
    """Verify locked counts against AGENTS.md Section 7 and 7b; fail on any diff."""
    strata_counts = df["stratum"].value_counts().to_dict()
    checks: list[tuple[str, int, int]] = [
        ("total_scored", int(len(df)), EXPECTED_TOTAL),
        ("excluded_total", int(excluded["count"]), EXPECTED_EXCLUDED),
        (
            "excluded_clustered",
            int(excluded["countsByReason"]["Clustered"]),
            EXPECTED_CLUSTERED,
        ),
        ("excluded_myca", int(excluded["countsByReason"]["MYCA"]), EXPECTED_MYCA),
    ]
    for name, exp in EXPECTED_STRATA.items():
        checks.append((f"stratum:{name}", int(strata_counts.get(name, 0)), exp))

    print("\nVERIFY (computed vs AGENTS.md Section 7 / 7b)")
    print(f"{'check':<62} {'computed':>8} {'expected':>8} {'ok':>4}")
    print("-" * 86)
    diffs = []
    for label, got, exp in checks:
        ok = got == exp
        print(f"{label:<62} {got:>8} {exp:>8} {'OK' if ok else 'FAIL':>4}")
        if not ok:
            diffs.append((label, got, exp))

    if diffs:
        print("\nVERIFY FAILED — diffs:", file=sys.stderr)
        for label, got, exp in diffs:
            print(f"  {label}: computed={got} expected={exp}", file=sys.stderr)
        sys.exit(1)

    print("\nVERIFY passed: all dataset and stratum counts match.")


def build_details_payload(df: pd.DataFrame) -> dict:
    """Write columnar descriptive fields in the exact same row order as projects.json."""
    offices = df["DistrictEngineeringOffice"].astype(str).tolist()
    office_vocab = sorted(set(offices))
    office_lookup = {v: i for i, v in enumerate(office_vocab)}
    return {
        "n": int(len(df)),
        "dicts": {
            "DistrictEngineeringOffice": office_vocab,
        },
        "columns": {
            "ProjectName": df["ProjectName"].astype(str).tolist(),
            "DistrictEngineeringOffice": [office_lookup[v] for v in offices],
            "StartDate": df["StartDate"].astype(str).tolist(),
            "ActualCompletionDate": df["ActualCompletionDate"].astype(str).tolist(),
        },
    }


def main() -> None:
    clean_df, raw_df = load_inputs()
    featured_df = prepare_features(clean_df)
    stratified_df = assign_strata(featured_df)
    scored_df = score_strata(stratified_df)

    excluded_payload = build_excluded_payload(raw_df)
    verify(scored_df, excluded_payload)

    projects_payload = build_projects_payload(scored_df)
    details_payload = build_details_payload(scored_df)
    model_card_payload = build_model_card(scored_df, excluded_payload)
    flags_summary = build_flags_summary(scored_df)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with PROJECTS_OUT.open("w", encoding="utf-8") as f:
        json.dump(projects_payload, f, ensure_ascii=False, separators=(",", ":"))
    with DETAILS_OUT.open("w", encoding="utf-8") as f:
        json.dump(details_payload, f, ensure_ascii=False, separators=(",", ":"))
    with EXCLUDED_OUT.open("w", encoding="utf-8") as f:
        json.dump(excluded_payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    with MODEL_CARD_OUT.open("w", encoding="utf-8") as f:
        json.dump(model_card_payload, f, ensure_ascii=False, indent=2)
        f.write("\n")

    if not SUMMARY_PATH.is_file():
        fail(f"STOP: {SUMMARY_PATH} not found. Run scripts/build_data.py first.")
    with SUMMARY_PATH.open("r", encoding="utf-8") as f:
        summary = json.load(f)
    summary["flags"] = flags_summary
    with SUMMARY_PATH.open("w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
        f.write("\n")

    sha256 = hashlib.sha256(PROJECTS_OUT.read_bytes()).hexdigest()
    print(f"\nWrote {PROJECTS_OUT} ({PROJECTS_OUT.stat().st_size:,} bytes, sha256={sha256})")
    print(f"Wrote {DETAILS_OUT} ({DETAILS_OUT.stat().st_size:,} bytes)")
    print(f"Wrote {EXCLUDED_OUT} ({EXCLUDED_OUT.stat().st_size:,} bytes)")
    print(f"Wrote {MODEL_CARD_OUT} ({MODEL_CARD_OUT.stat().st_size:,} bytes)")
    print(f"Updated {SUMMARY_PATH} ({SUMMARY_PATH.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
