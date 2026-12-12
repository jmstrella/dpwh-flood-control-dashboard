# FlowWatch Research Results Summary

## Dataset profile

- **Scored projects:** 9,698
- **Total contract value:** PHP 541,594,937,241.39
- **Regions represented:** 16
- **Project types represented:** 18
- **Funding-year range:** 2018–2025
- **Median contract cost:** PHP 48,994,905.24
- **Median project duration:** 228 days

## Descriptive findings

- Contract cost ranges from PHP 1,154,359.00 to PHP 289,500,000.00; its median is PHP 48,994,905.24.
- Project duration ranges from 14 to 2,012 days; its median is 228 days.
- Median cost variance is -0.005%.
- 7,163 projects (73.86%) are below ABC, 1,766 (18.21%) are exactly at ABC, and 769 (7.93%) are above ABC.
- The domain-defined extreme-variance rule (CostVariancePct < -10% OR > +5%) identifies 235 projects (2.42%). This is a descriptive cost-variance rule, not the Isolation Forest flag rule.

## Anomaly-screening results

The existing model output was joined to the cleaned dataset by ProjectId and row order was checked. The model uses stratified Isolation Forest scores, expressed as within-project-type percentiles. The dashboard screening rule is `scorePctInType >= 100 - t`.

- **1%:** 105 projects (1.08%), using a score-percentile cutoff of 99.0.

- **2.4%:** 243 projects (2.51%), using a score-percentile cutoff of 97.6.

- **3%:** 301 projects (3.10%), using a score-percentile cutoff of 97.0.

At the 2.4% setting, the saved overlap diagnostic reports:
- Domain-defined extreme-variance projects: 235
- Projects flagged by the Isolation Forest percentile threshold: 243
- Both conditions: 113
- Flagged by the model threshold only: 130
- Extreme cost variance only: 122

## Model configuration

- **Algorithm:** IsolationForest
- **Features:** cost_ratio, log_cost, log_duration, cpd_rel
- **Number of estimators:** 300
- **Random state:** 42
- **Contamination:** auto
- **Threshold default:** 2.4% top-tail percentile setting.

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
