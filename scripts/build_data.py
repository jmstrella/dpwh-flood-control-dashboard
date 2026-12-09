"""Build docs/data/summary.json from the cleaned analysis CSV.

Reads data/raw/dpwh_flood_control_cleaned.csv only. Does not invent or
adjust values. Prints a VERIFY table against AGENTS.md Section 7 and
exits non-zero on any mismatch.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import pandas as pd

BASE = Path(__file__).resolve().parent.parent
CSV_PATH = BASE / "data" / "raw" / "dpwh_flood_control_cleaned.csv"
OUT_PATH = BASE / "docs" / "data" / "summary.json"

MINOR_TYPE_THRESHOLD = 100  # types with fewer projects are pooled as "Other"
OTHER_LABEL = "Other (10 minor types)"


def fail(msg: str) -> None:
    print(msg, file=sys.stderr)
    sys.exit(1)


def load_csv() -> pd.DataFrame:
    if not CSV_PATH.is_file():
        fail(
            f"STOP: CSV not found at {CSV_PATH}.\n"
            "Provide data/raw/dpwh_flood_control_cleaned.csv. "
            "Do not create sample data."
        )
    return pd.read_csv(CSV_PATH)


def band_counts(v: pd.Series) -> dict[str, int]:
    return {
        "aboveABC": int((v > 0).sum()),
        "exactABC": int((v == 0).sum()),
        "zeroToMinus3": int(((v >= -3) & (v < 0)).sum()),
        "minus3ToMinus10": int(((v >= -10) & (v < -3)).sum()),
        "moreThan10Below": int((v < -10).sum()),
    }


def type_stats(df: pd.DataFrame) -> list[dict]:
    rows: list[dict] = []
    cpd = df["ContractCost"] / df["ProjectDurationDays"]

    for name, g in df.groupby("TypeOfWork", sort=False):
        g_cpd = cpd.loc[g.index]
        rows.append(
            {
                "type": name,
                "n": int(len(g)),
                "medianCost": float(g["ContractCost"].median()),
                "medianDays": float(g["ProjectDurationDays"].median()),
                "meanVarPct": float(g["CostVariancePct"].mean()),
                "stdVarPct": float(g["CostVariancePct"].std(ddof=1)),
                "medianCostPerDay": float(g_cpd.median()),
                "pooled": False,
            }
        )

    minor_mask = df["TypeOfWork"].map(
        df["TypeOfWork"].value_counts()
    ) < MINOR_TYPE_THRESHOLD
    other = df.loc[minor_mask]
    other_cpd = cpd.loc[other.index]
    rows.append(
        {
            "type": OTHER_LABEL,
            "n": int(len(other)),
            "medianCost": float(other["ContractCost"].median()),
            "medianDays": float(other["ProjectDurationDays"].median()),
            "meanVarPct": float(other["CostVariancePct"].mean()),
            "stdVarPct": float(other["CostVariancePct"].std(ddof=1)),
            "medianCostPerDay": float(other_cpd.median()),
            "pooled": True,
        }
    )
    rows.sort(key=lambda r: (-r["n"], r["type"]))
    return rows


def year_stats(df: pd.DataFrame) -> list[dict]:
    out = []
    for year, g in df.groupby("FundingYear", sort=True):
        out.append(
            {
                "year": int(year),
                "n": int(len(g)),
                "meanVarPct": float(g["CostVariancePct"].mean()),
                "medianDays": float(g["ProjectDurationDays"].median()),
            }
        )
    return out


def region_stats(df: pd.DataFrame) -> list[dict]:
    n_total = len(df)
    extreme = (df["CostVariancePct"] < -10) | (df["CostVariancePct"] > 5)
    out = []
    for region, g in df.groupby("Region", sort=True):
        n = len(g)
        ex = int(extreme.loc[g.index].sum())
        out.append(
            {
                "region": region,
                "n": int(n),
                "shareOfProjects": float(n / n_total * 100),
                "totalValueBillion": float(g["ContractCost"].sum() / 1e9),
                "meanVarPct": float(g["CostVariancePct"].mean()),
                "medianVarPct": float(g["CostVariancePct"].median()),
                "exactPct": float((g["CostVariance"] == 0).mean() * 100),
                "overPct": float((g["CostVariance"] > 0).mean() * 100),
                "extremeCount": ex,
                "extremeRatePct": float(ex / n * 100) if n else 0.0,
            }
        )
    out.sort(key=lambda r: -r["n"])
    return out


def island_stats(df: pd.DataFrame) -> list[dict]:
    n_total = len(df)
    out = []
    for island, g in df.groupby("MainIsland", sort=True):
        n = len(g)
        out.append(
            {
                "island": island,
                "n": int(n),
                "shareOfProjects": float(n / n_total * 100),
                "totalValueBillion": float(g["ContractCost"].sum() / 1e9),
            }
        )
    out.sort(key=lambda r: -r["n"])
    return out


def top_contractors_by_count(df: pd.DataFrame, k: int = 10) -> list[dict]:
    vc = df["Contractor"].value_counts().head(k)
    return [{"contractor": str(name), "n": int(n)} for name, n in vc.items()]


def concentration(df: pd.DataFrame, curve_points: int = 100) -> dict:
    cs = (
        df.groupby("Contractor", sort=False)["ContractCost"]
        .sum()
        .sort_values(ascending=False)
    )
    tot = float(cs.sum())
    n_c = len(cs)
    cum = cs.cumsum() / tot
    top1_n = max(1, math.ceil(n_c * 0.01))
    shares = {
        "top10SharePct": float(cs.head(10).sum() / tot * 100),
        "top15SharePct": float(cs.head(15).sum() / tot * 100),
        "top1PctSharePct": float(cs.head(top1_n).sum() / tot * 100),
        "contractorsForHalfValue": int((cum < 0.5).sum() + 1),
        "nContractors": int(n_c),
    }

    # Downsample Lorenz-type curve to ~curve_points (plus endpoints).
    ranks = pd.Series(range(1, n_c + 1), index=cs.index)
    pct_contractors = ranks / n_c * 100
    cum_pct = cum * 100
    step = max(1, n_c // curve_points)
    idx = list(range(0, n_c, step))
    if idx[-1] != n_c - 1:
        idx.append(n_c - 1)
    curve = [
        {
            "pctContractors": float(pct_contractors.iloc[i]),
            "pctValue": float(cum_pct.iloc[i]),
        }
        for i in idx
    ]
    shares["curve"] = curve
    return shares


def variance_histogram(v: pd.Series) -> list[dict]:
    """Counts only. 5-point bins below -10; 0.25-point bins from -10 to +8."""
    bins: list[dict] = []

    # Wider bins below -10: ..., [-20,-15), [-15,-10)
    lo = -100.0
    while lo < -10:
        hi = lo + 5
        if hi > -10:
            hi = -10.0
        count = int(((v >= lo) & (v < hi)).sum())
        bins.append({"lo": lo, "hi": hi, "count": count})
        lo = hi

    # Fine bins [-10, +8)
    lo = -10.0
    while lo < 8:
        hi = round(lo + 0.25, 10)
        if hi > 8:
            hi = 8.0
        # Last fine bin includes the right edge so max (+7.72) is counted.
        if hi >= 8:
            count = int(((v >= lo) & (v <= 8)).sum())
        else:
            count = int(((v >= lo) & (v < hi)).sum())
        bins.append({"lo": float(lo), "hi": float(hi), "count": count})
        lo = hi

    return bins


def build_summary(df: pd.DataFrame) -> dict:
    v = df["CostVariancePct"]
    extreme = (v < -10) | (v > 5)
    return {
        "kpis": {
            "rows": int(len(df)),
            "totalValueBillion": float(df["ContractCost"].sum() / 1e9),
            "pctBelowABC": float((df["CostVariance"] < 0).mean() * 100),
            "pctExactABC": float((df["CostVariance"] == 0).mean() * 100),
            "pctAboveABC": float((df["CostVariance"] > 0).mean() * 100),
            "extremeCount": int(extreme.sum()),
        },
        "bands": band_counts(v),
        "typeStats": type_stats(df),
        "yearStats": year_stats(df),
        "regionStats": region_stats(df),
        "islandStats": island_stats(df),
        "topContractorsByCount": top_contractors_by_count(df),
        "concentration": concentration(df),
        "varianceHistogram": variance_histogram(v),
    }


def verify(df: pd.DataFrame, summary: dict) -> None:
    """Compare computed values to AGENTS.md Section 7 locked facts."""
    v = df["CostVariancePct"]
    bands = band_counts(v)
    type_counts = df["TypeOfWork"].value_counts()
    fms = int(
        type_counts.get("Construction of Flood Mitigation Structure", 0)
    )
    minor_n = int(type_counts[type_counts < MINOR_TYPE_THRESHOLD].sum())
    years = df["FundingYear"].value_counts().sort_index().to_dict()
    cs = (
        df.groupby("Contractor")["ContractCost"]
        .sum()
        .sort_values(ascending=False)
    )
    tot = float(cs.sum())
    top10 = round(cs.head(10).sum() / tot * 100, 1)
    top15 = round(cs.head(15).sum() / tot * 100, 1)

    checks = [
        ("rows", int(len(df)), 9698),
        ("totalValueBillion_1dp", round(df["ContractCost"].sum() / 1e9, 1), 541.6),
        ("band_aboveABC", bands["aboveABC"], 769),
        ("band_exactABC", bands["exactABC"], 1766),
        ("band_zeroToMinus3", bands["zeroToMinus3"], 6173),
        ("band_minus3ToMinus10", bands["minus3ToMinus10"], 756),
        ("band_moreThan10Below", bands["moreThan10Below"], 234),
        ("extremeCount", int(((v < -10) | (v > 5)).sum()), 235),
        ("FloodMitigationStructure_n", fms, 6253),
        ("ten_minor_types_total", minor_n, 78),
        ("year_2018", int(years.get(2018, 0)), 7),
        ("year_2019", int(years.get(2019, 0)), 3),
        ("year_2020", int(years.get(2020, 0)), 34),
        ("year_2021", int(years.get(2021, 0)), 576),
        ("year_2022", int(years.get(2022, 0)), 3280),
        ("year_2023", int(years.get(2023, 0)), 3419),
        ("year_2024", int(years.get(2024, 0)), 2344),
        ("year_2025", int(years.get(2025, 0)), 35),
        ("Luzon_n", int((df["MainIsland"] == "Luzon").sum()), 6575),
        ("Region_III_n", int((df["Region"] == "Region III").sum()), 1617),
        ("n_regions", int(df["Region"].nunique()), 16),
        ("n_provinces", int(df["Province"].nunique()), 84),
        ("n_contractor_strings", int(df["Contractor"].nunique()), 2409),
        ("n_types", int(df["TypeOfWork"].nunique()), 18),
        ("top10_value_share_1dp", top10, 10.3),
        ("top15_value_share_1dp", top15, 13.6),
        (
            "varianceHistogram_sum",
            int(sum(b["count"] for b in summary["varianceHistogram"])),
            9698,
        ),
    ]

    # Also confirm summary.json mirrors the same KPI/band numbers.
    k = summary["kpis"]
    checks.extend(
        [
            ("summary.kpis.rows", k["rows"], 9698),
            ("summary.bands.aboveABC", summary["bands"]["aboveABC"], 769),
            ("summary.bands.exactABC", summary["bands"]["exactABC"], 1766),
            (
                "summary.bands.zeroToMinus3",
                summary["bands"]["zeroToMinus3"],
                6173,
            ),
            (
                "summary.bands.minus3ToMinus10",
                summary["bands"]["minus3ToMinus10"],
                756,
            ),
            (
                "summary.bands.moreThan10Below",
                summary["bands"]["moreThan10Below"],
                234,
            ),
            ("summary.kpis.extremeCount", k["extremeCount"], 235),
            (
                "summary.concentration.top10_1dp",
                round(summary["concentration"]["top10SharePct"], 1),
                10.3,
            ),
            (
                "summary.concentration.top15_1dp",
                round(summary["concentration"]["top15SharePct"], 1),
                13.6,
            ),
        ]
    )

    print("\nVERIFY (computed vs AGENTS.md Section 7)")
    print(f"{'check':<36} {'computed':>12} {'expected':>12} {'ok':>4}")
    print("-" * 68)
    diffs = []
    for name, got, exp in checks:
        ok = got == exp
        mark = "OK" if ok else "FAIL"
        print(f"{name:<36} {got!s:>12} {exp!s:>12} {mark:>4}")
        if not ok:
            diffs.append((name, got, exp))

    if diffs:
        print("\nVERIFY FAILED — diffs:", file=sys.stderr)
        for name, got, exp in diffs:
            print(f"  {name}: computed={got!r} expected={exp!r}", file=sys.stderr)
        sys.exit(1)

    print("\nVERIFY passed: all checks match AGENTS.md Section 7.")


def main() -> None:
    df = load_csv()
    summary = build_summary(df)
    verify(df, summary)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
        f.write("\n")
    size = OUT_PATH.stat().st_size
    print(f"Wrote {OUT_PATH} ({size:,} bytes)")


if __name__ == "__main__":
    main()
