from pathlib import Path
import os
import runpy
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = BASE_DIR / "outputs"
FIGURES_DIR = OUTPUT_DIR / "figures"

RAW_CSV = BASE_DIR / "data" / "raw" / "dpwh_flood_control_projects.csv"
CLEAN_CSV = BASE_DIR / "data" / "raw" / "dpwh_flood_control_cleaned.csv"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
FIGURES_DIR.mkdir(parents=True, exist_ok=True)

original_read_csv = pd.read_csv

def redirected_read_csv(filepath, *args, **kwargs):
    filename = Path(filepath).name

    if filename == "dpwh_flood_control_projects__2_.csv":
        filepath = RAW_CSV
    elif filename == "dpwh_flood_control_cleaned.csv":
        filepath = CLEAN_CSV

    return original_read_csv(filepath, *args, **kwargs)

original_cwd = Path.cwd()

try:
    os.chdir(OUTPUT_DIR)

    print("\n===== RUNNING ORIGINAL EDA SCRIPT =====")
    pd.read_csv = redirected_read_csv

    try:
        runpy.run_path(str(BASE_DIR / "code" / "eda.py"))
    finally:
        pd.read_csv = original_read_csv

    print("\n===== RUNNING ORIGINAL FIGURE SCRIPT =====")
    runpy.run_path(str(BASE_DIR / "code" / "figs.py"))

    generated = list(FIGURES_DIR.glob("*.png"))

    print("\n===== RESEARCH OUTPUT SUMMARY =====")
    print("Intermediate dataset:", OUTPUT_DIR / "df.pkl")
    print("Generated figures:", len(generated))
    print("Figure directory:", FIGURES_DIR)

finally:
    pd.read_csv = original_read_csv
    os.chdir(original_cwd)
