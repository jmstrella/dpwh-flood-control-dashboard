"""
Export reproducible research tables, figures, and a results summary for FlowWatch.

Run from the repository root:
    python scripts/export_research.py

Inputs:
    data/raw/dpwh_flood_control_cleaned.csv
    docs/data/projects.json
    docs/data/summary.json

This script does not refit the model. It exports the saved Isolation Forest
scores and computes descriptive outputs directly from the cleaned dataset.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


BASE = Path(__file__).resolve().parent.parent
CLEAN_CSV = BASE / "data" / "raw" / "dpwh_flood_control_cleaned.csv"
PROJECTS_JSON = BASE / "docs" / "data" / "projects.json"
SUMMARY_JSON = BASE / "docs" / "data" / "summary.json"

OUT = BASE / "research"
TABLES = OUT / "tables"
FIGURES = OUT / "figures"

EXPECTED_N = 9698
DEFAULT_T = 2.4
EXTREME_LOW = -10.0
EXTREME_HIGH = 5.0


def stop(message: str) -> None:
    print(f"\nSTOP: {message}", file=sys.stderr)
    raise SystemExit(1)


def require_columns(df: pd.DataFrame, columns: list[str]) -> None:
    missing = [c for c in columns if c not in df.columns]
    if missing:
        stop(f"Cleaned CSV is missing required columns: {missing}")


def load_inputs() -> tuple[pd.DataFrame, dict, dict]:
    for path in (CLEAN_CSV, PROJECTS_JSON, SUMMARY_JSON):
        if not path.is_file():
            stop(f"Required input not found: {path}")

    df = pd.read_csv(CLEAN_CSV)
    projects = json.loads(PROJECTS_JSON.read_text(encoding="utf-8"))
    summary = json.loads(SUMMARY_JSON.read_text(encoding="utf-8"))

    required = [
        "ProjectId", "Region", "Province", "MainIsland", "TypeOfWork",
        "FundingYear", "ApprovedBudgetForContract", "ContractCost",
        "CostVariance", "CostVariancePct", "ProjectDurationDays",
    ]
    require_columns(df, required)

    n = int(projects.get("n", -1))
    columns = projects.get("columns", {})
    dicts = projects.get("dicts", {})
    if n != len(df):
        stop(f"Row mismatch: cleaned CSV has {len(df):,}, projects.json has {n:,}.")
    if "scorePctInType" not in columns or "type" not in columns or "region" not in columns:
        stop("projects.json does not contain the expected score/type/region arrays.")
    for key in ("scorePctInType", "type", "region"):
        if len(columns[key]) != n:
            stop(f"projects.json column {key!r} has an unexpected length.")
    if "type" not in dicts or "region" not in dicts:
        stop("projects.json is missing the type or region dictionaries.")

    # Guard against a row-order mismatch before joining scores to the CSV.
    if "ProjectId" not in columns or len(columns["ProjectId"]) != n:
        stop("projects.json is missing its ProjectId array.")
    csv_ids = df["ProjectId"].astype(str).tolist()
    json_ids = [str(x) for x in columns["ProjectId"]]
    if csv_ids != json_ids:
        stop("ProjectId order differs between cleaned CSV and projects.json. Refusing to misalign scores.")

    scores = pd.DataFrame({
        "ProjectId": json_ids,
        "scorePctInType": pd.to_numeric(columns["scorePctInType"], errors="coerce"),
        "modelType": [dicts["type"][int(i)] for i in columns["type"]],
        "modelRegion": [dicts["region"][int(i)] for i in columns["region"]],
        "lowConfidence": columns.get("lowConfidence", [False] * n),
    })
    if scores["scorePctInType"].isna().any():
        stop("Missing or non-numeric scorePctInType values found.")
    if scores["modelType"].tolist() != df["TypeOfWork"].astype(str).tolist():
        stop("Project type order does not match between CSV and projects.json.")
    if scores["modelRegion"].tolist() != df["Region"].astype(str).tolist():
        stop("Region order does not match between CSV and projects.json.")

    result = df.copy()
    result["scorePctInType"] = scores["scorePctInType"].to_numpy()
    result["modelLowConfidence"] = scores["lowConfidence"].astype(bool).to_numpy()

    if len(result) != EXPECTED_N:
        print(f"WARNING: Expected {EXPECTED_N:,} scored rows based on the current project specification; found {len(result):,}.")
    return result, projects, summary


def write_tables(df: pd.DataFrame, summary: dict) -> dict:
    TABLES.mkdir(parents=True, exist_ok=True)

    numeric = [
        "ContractCost", "ApprovedBudgetForContract", "CostVariance",
        "CostVariancePct", "ProjectDurationDays",
    ]
    profile_rows = [
        ("scored_projects", len(df), "count"),
        ("regions", df["Region"].nunique(), "count"),
        ("provinces", df["Province"].nunique(), "count"),
        ("municipalities", df["Municipality"].nunique() if "Municipality" in df else np.nan, "count"),
        ("project_types", df["TypeOfWork"].nunique(), "count"),
        ("funding_year_min", df["FundingYear"].min(), "year"),
        ("funding_year_max", df["FundingYear"].max(), "year"),
        ("total_contract_value_php", df["ContractCost"].sum(), "PHP"),
        ("mean_contract_cost_php", df["ContractCost"].mean(), "PHP"),
        ("median_contract_cost_php", df["ContractCost"].median(), "PHP"),
        ("excluded_projects_from_raw", summary.get("excluded", {}).get("count", np.nan), "count"),
    ]
    pd.DataFrame(profile_rows, columns=["metric", "value", "unit"]).to_csv(
        TABLES / "dataset_profile.csv", index=False
    )

    stats = df[numeric].describe(percentiles=[.25, .50, .75, .90, .95, .99]).T
    stats.index.name = "variable"
    stats.reset_index().to_csv(TABLES / "descriptive_statistics.csv", index=False)

    region = (
        df.groupby("Region", dropna=False)
        .agg(
            project_count=("ProjectId", "count"),
            total_contract_value_php=("ContractCost", "sum"),
            median_contract_cost_php=("ContractCost", "median"),
            median_duration_days=("ProjectDurationDays", "median"),
            mean_cost_variance_pct=("CostVariancePct", "mean"),
            median_cost_variance_pct=("CostVariancePct", "median"),
        )
        .reset_index()
        .sort_values("project_count", ascending=False)
    )
    region["project_share_pct"] = region["project_count"] / len(df) * 100
    region.to_csv(TABLES / "regional_distribution.csv", index=False)

    ptype = (
        df.groupby("TypeOfWork", dropna=False)
        .agg(
            project_count=("ProjectId", "count"),
            total_contract_value_php=("ContractCost", "sum"),
            median_contract_cost_php=("ContractCost", "median"),
            median_duration_days=("ProjectDurationDays", "median"),
            median_cost_variance_pct=("CostVariancePct", "median"),
        )
        .reset_index()
        .sort_values("project_count", ascending=False)
    )
    ptype["project_share_pct"] = ptype["project_count"] / len(df) * 100
    ptype.to_csv(TABLES / "project_type_distribution.csv", index=False)

    v = df["CostVariancePct"]
    variance_rows = [
        ("above_abc", int((v > 0).sum()), "CostVariancePct > 0"),
        ("exact_abc", int((v == 0).sum()), "CostVariancePct = 0"),
        ("below_abc", int((v < 0).sum()), "CostVariancePct < 0"),
        ("below_abc_more_than_3pct", int((v < -3).sum()), "CostVariancePct < -3"),
        ("below_abc_more_than_10pct", int((v < -10).sum()), "CostVariancePct < -10"),
        ("above_abc_more_than_5pct", int((v > 5).sum()), "CostVariancePct > 5"),
        ("extreme_domain_rule", int(((v < EXTREME_LOW) | (v > EXTREME_HIGH)).sum()), "CostVariancePct < -10 OR > 5"),
    ]
    variance = pd.DataFrame(variance_rows, columns=["category", "project_count", "rule"])
    variance["share_pct"] = variance["project_count"] / len(df) * 100
    variance.to_csv(TABLES / "cost_variance_summary.csv", index=False)

    flags = summary.get("flags", {})
    thresholds = flags.get("thresholds", {})
    if not thresholds:
        stop("summary.json has no flags.thresholds. Run scripts/build_flags.py first.")
    anomaly_rows = []
    for key in ("1", "2.4", "3"):
        if key not in thresholds:
            continue
        item = thresholds[key]
        anomaly_rows.append({
            "threshold_t_pct": item.get("t", float(key)),
            "score_percentile_cutoff": item.get("cutoff", 100 - float(key)),
            "flagged_projects": item.get("totalFlagged"),
            "flagged_share_pct": item.get("flagRatePct"),
            "interpretation": "Top-tail score percentile screening threshold; not anomaly probability or model contamination.",
        })
    overlap = flags.get("extremeOverlapAt2_4", {})
    for name, value in overlap.items():
        anomaly_rows.append({
            "threshold_t_pct": DEFAULT_T,
            "score_percentile_cutoff": 100 - DEFAULT_T,
            "flagged_projects": value,
            "flagged_share_pct": value / len(df) * 100 if len(df) else np.nan,
            "interpretation": f"Overlap diagnostic: {name}",
        })
    pd.DataFrame(anomaly_rows).to_csv(TABLES / "anomaly_detection_results.csv", index=False)

    return {
        "region": region,
        "ptype": ptype,
        "variance": variance,
        "thresholds": thresholds,
        "overlap": overlap,
    }


def save_figures(df: pd.DataFrame, tables: dict) -> None:
    FIGURES.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({"figure.dpi": 120, "savefig.dpi": 180, "font.size": 9})

    # Figure 1: project distribution by type.
    p = tables["ptype"].sort_values("project_count", ascending=True)
    fig, ax = plt.subplots(figsize=(9, 6))
    ax.barh(p["TypeOfWork"], p["project_count"])
    ax.set_xlabel("Number of projects")
    ax.set_title("Distribution of DPWH flood-control projects by type")
    ax.grid(axis="x", alpha=.2)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig01_project_distribution.png")
    plt.close(fig)

    # Figure 2: cost distribution in PHP millions, with log-scale companion panel.
    fig, axes = plt.subplots(1, 2, figsize=(10, 4))
    cost_m = df["ContractCost"] / 1_000_000
    axes[0].hist(cost_m, bins=55)
    axes[0].set_xlabel("Contract cost (PHP millions)")
    axes[0].set_ylabel("Projects")
    axes[0].set_title("Original scale")
    axes[1].hist(np.log10(df.loc[df["ContractCost"] > 0, "ContractCost"]), bins=55)
    axes[1].set_xlabel("log10 contract cost (PHP)")
    axes[1].set_title("Log10 scale")
    fig.suptitle("Distribution of contract costs")
    fig.tight_layout()
    fig.savefig(FIGURES / "fig02_cost_distribution.png")
    plt.close(fig)

    # Figure 3: project duration.
    fig, axes = plt.subplots(1, 2, figsize=(10, 4))
    duration = df["ProjectDurationDays"]
    axes[0].hist(duration, bins=65)
    axes[0].set_xlabel("Duration (days)")
    axes[0].set_ylabel("Projects")
    axes[0].set_title("Original scale")
    axes[1].hist(np.log10(duration[duration > 0]), bins=55)
    axes[1].set_xlabel("log10 duration (days)")
    axes[1].set_title("Log10 scale")
    fig.suptitle("Distribution of project duration")
    fig.tight_layout()
    fig.savefig(FIGURES / "fig03_project_duration.png")
    plt.close(fig)

    # Figure 4: project distribution by administrative region.
    r = tables["region"].sort_values("project_count", ascending=True)
    fig, ax = plt.subplots(figsize=(9, 6))
    ax.barh(r["Region"], r["project_count"])
    ax.set_xlabel("Number of projects")
    ax.set_title("Distribution of projects by region")
    ax.grid(axis="x", alpha=.2)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig04_regional_distribution.png")
    plt.close(fig)

    # Figure 5: saved Isolation Forest score percentiles and 2.4% top-tail cutoff.
    cutoff = 100 - DEFAULT_T
    fig, axes = plt.subplots(1, 2, figsize=(10, 4))
    axes[0].hist(df["scorePctInType"], bins=50)
    axes[0].axvline(cutoff, linestyle="--", linewidth=1.5, label=f"Cutoff: {cutoff:.1f}")
    axes[0].set_xlabel("Within-type anomaly-score percentile")
    axes[0].set_ylabel("Projects")
    axes[0].set_title("Score percentile distribution")
    axes[0].legend()
    flagged = df["scorePctInType"] >= cutoff
    counts = pd.Series({
        "Not flagged": int((~flagged).sum()),
        "Flagged for review": int(flagged.sum()),
    })
    axes[1].bar(counts.index, counts.values)
    axes[1].set_ylabel("Projects")
    axes[1].set_title("2.4% top-tail screening")
    axes[1].tick_params(axis="x", rotation=10)
    fig.suptitle("Isolation Forest screening results")
    fig.tight_layout()
    fig.savefig(FIGURES / "fig05_anomaly_distribution.png")
    plt.close(fig)


def write_summary(df: pd.DataFrame, projects: dict, summary: dict, tables: dict) -> None:
    flags = summary.get("flags", {})
    thresholds = tables["thresholds"]
    overlap = tables["overlap"]
    v = df["CostVariancePct"]
    t = df["ProjectDurationDays"]
    c = df["ContractCost"]

    def threshold_line(key: str) -> str:
        item = thresholds.get(key)
        if not item:
            return f"- {key}%: not available in summary.json"
        return (
            f"- **{key}%:** {int(item['totalFlagged']):,} projects "
            f"({item['flagRatePct']:.2f}%), using a score-percentile cutoff "
            f"of {item['cutoff']:.1f}."
        )

    model_card_path = BASE / "docs" / "data" / "model_card.json"
    model_card = {}
    if model_card_path.is_file():
        model_card = json.loads(model_card_path.read_text(encoding="utf-8"))
    features = model_card.get("features", ["cost_ratio", "log_cost", "log_duration", "cpd_rel"])
    params = model_card.get("parameters", {})

    text = f"""# FlowWatch Research Results Summary

## Dataset profile

- **Scored projects:** {len(df):,}
- **Total contract value:** PHP {c.sum():,.2f}
- **Regions represented:** {df['Region'].nunique()}
- **Project types represented:** {df['TypeOfWork'].nunique()}
- **Funding-year range:** {int(df['FundingYear'].min())}–{int(df['FundingYear'].max())}
- **Median contract cost:** PHP {c.median():,.2f}
- **Median project duration:** {t.median():,.0f} days

## Descriptive findings

- Contract cost ranges from PHP {c.min():,.2f} to PHP {c.max():,.2f}; its median is PHP {c.median():,.2f}.
- Project duration ranges from {t.min():,.0f} to {t.max():,.0f} days; its median is {t.median():,.0f} days.
- Median cost variance is {v.median():.3f}%.
- {int((v < 0).sum()):,} projects ({(v < 0).mean()*100:.2f}%) are below ABC, {int((v == 0).sum()):,} ({(v == 0).mean()*100:.2f}%) are exactly at ABC, and {int((v > 0).sum()):,} ({(v > 0).mean()*100:.2f}%) are above ABC.
- The domain-defined extreme-variance rule (CostVariancePct < -10% OR > +5%) identifies {int(((v < -10) | (v > 5)).sum()):,} projects ({(((v < -10) | (v > 5)).mean()*100):.2f}%). This is a descriptive cost-variance rule, not the Isolation Forest flag rule.

## Anomaly-screening results

The existing model output was joined to the cleaned dataset by ProjectId and row order was checked. The model uses stratified Isolation Forest scores, expressed as within-project-type percentiles. The dashboard screening rule is `scorePctInType >= 100 - t`.

{threshold_line('1')}

{threshold_line('2.4')}

{threshold_line('3')}

At the 2.4% setting, the saved overlap diagnostic reports:
- Domain-defined extreme-variance projects: {overlap.get('extremeTotal', 'not available')}
- Projects flagged by the Isolation Forest percentile threshold: {overlap.get('flaggedTotal', 'not available')}
- Both conditions: {overlap.get('flaggedAndExtreme', 'not available')}
- Flagged by the model threshold only: {overlap.get('flaggedOnly', 'not available')}
- Extreme cost variance only: {overlap.get('extremeOnly', 'not available')}

## Model configuration

- **Algorithm:** {model_card.get('algorithm', 'IsolationForest')}
- **Features:** {', '.join(features)}
- **Number of estimators:** {params.get('n_estimators', 'not recorded')}
- **Random state:** {params.get('random_state', 'not recorded')}
- **Contamination:** {params.get('contamination', 'not recorded')}
- **Threshold default:** {model_card.get('sensitivityRange', {}).get('default', DEFAULT_T)}% top-tail percentile setting.

The threshold percentage is a user-facing sensitivity setting applied to the within-type score percentile. It is **not** the model's contamination parameter, an estimated probability, or a validated prevalence of anomalous projects.

## Interpretation and limitations

These results describe statistical patterns and screening outputs in the available project records. A flagged project is a record selected for further human review; it is not proof of fraud, corruption, overpricing, defective construction, or any other misconduct.

The dataset has no ground-truth labels and no physical scope measurements (such as length, area, or volume). Therefore, model accuracy metrics such as precision, recall, F1, or ROC-AUC cannot be calculated from these data alone. Project type is used to stratify model fitting; the pooled minor-type group has lower confidence because it combines several small categories. Region and geography are contextual variables, not model inputs.

The 2.4% default is a configurable screening threshold. The current implementation documents sensitivity settings of 1%, 2.4%, and 3%; it does not establish that 2.4% is an empirically optimal threshold. Treat it as a provisional operating setting, not a statistically validated cutoff.

## Reproducibility

This summary was generated from:
- `data/raw/dpwh_flood_control_cleaned.csv`
- `docs/data/projects.json`
- `docs/data/summary.json`
- `docs/data/model_card.json` (when available)

Generated tables are in `research/tables/`; generated figures are in `research/figures/`.
"""
    (OUT / "results_summary.md").write_text(text, encoding="utf-8")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    df, projects, summary = load_inputs()
    print(f"Loaded {len(df):,} cleaned projects and aligned saved model scores.")
    tables = write_tables(df, summary)
    save_figures(df, tables)
    write_summary(df, projects, summary, tables)

    expected_tables = [
        "dataset_profile.csv", "descriptive_statistics.csv",
        "regional_distribution.csv", "project_type_distribution.csv",
        "cost_variance_summary.csv", "anomaly_detection_results.csv",
    ]
    expected_figures = [
        "fig01_project_distribution.png", "fig02_cost_distribution.png",
        "fig03_project_duration.png", "fig04_regional_distribution.png",
        "fig05_anomaly_distribution.png",
    ]
    missing = [str(TABLES / x) for x in expected_tables if not (TABLES / x).is_file()]
    missing += [str(FIGURES / x) for x in expected_figures if not (FIGURES / x).is_file()]
    if missing or not (OUT / "results_summary.md").is_file():
        stop(f"Export did not produce every expected file: {missing}")

    print("\nRESEARCH EXPORT COMPLETE")
    print(f"Tables: {len(expected_tables)} -> {TABLES}")
    print(f"Figures: {len(expected_figures)} -> {FIGURES}")
    print(f"Summary: {OUT / 'results_summary.md'}")
    print("No model was retrained; saved model outputs were exported as-is.")


if __name__ == "__main__":
    main()
