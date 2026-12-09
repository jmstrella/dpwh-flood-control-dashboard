# Exploratory Data Analysis of DPWH Flood Control Projects in the Philippines (2018–2025)

*Groundwork for anomaly detection and geospatial visualization of flood-control spending*

---

## 1. Title and Abstract

**Abstract.** Flood-control spending by the Department of Public Works and Highways (DPWH) has drawn intense public scrutiny over contractor concentration and questionable projects. This paper presents an exploratory data analysis (EDA) of a public Kaggle dataset of 9,855 DPWH flood-control contracts, of which 9,698 have a usable approved budget and are analyzed here (₱541.6 billion in total contract value). We document the cleaning decisions, describe the numerical and categorical variables, and examine how cost variance (contract cost relative to the Approved Budget for the Contract, ABC), duration, project type, region, year and contractor relate to one another.

Four findings stand out:

1. Projects are overwhelmingly awarded at or just below the ABC: the median cost variance is about 0%, 73.9% of projects are below the ABC, 18.2% exactly at it, and only 7.9% above it.
2. The distribution has a thin, extreme left tail: 235 projects (2.4%) fall below −10% or above +5%, and almost all are deep under-bids, concentrated in Region V, Region IV-B, Region IV-A and Region IX.
3. The data is heavily imbalanced: one project type makes up 64.5% of rows and 93% of projects fall in 2022–2024.
4. Median cost-per-day differs about fivefold across project types (drainage ≈ ₱60k/day vs ≈ ₱217–306k/day for most structures), so cross-type comparison without stratification would be unfair.

We conclude with feature-selection and modeling recommendations for a stratified Isolation Forest, using scope-invariant ratio features, and list the limits of what this dataset can support.

**Keywords:** public infrastructure, flood control, cost variance, procurement, EDA, anomaly detection.

---

## 2. Introduction

### 2.1 Background and problem context

The Philippines is one of the most typhoon- and flood-exposed countries in the world, and flood control is a large, recurring line item of public works. Since 2025, news reports and government statements have drawn attention to contractor concentration in flood-control contracts and to allegations of ghost or substandard projects (Journal News, n.d.; Philstar, 2025; PCO, 2025). These claims are difficult to evaluate without first understanding what "normal" looks like in the underlying project records.

A further difficulty is that project records contain **no physical scope data** (length, area, volume), so projects of very different size and type cannot be compared on cost alone. Any later anomaly-detection effort must therefore first understand the scale, skew, category imbalance and ratio structure of the data. That is the purpose of this EDA.

### 2.2 Objectives and guiding questions

**Objectives:** (1) characterize the distribution of flood-control projects and funds across regions, provinces, contractors, years and project types; (2) understand cost, duration and cost-variance patterns; (3) assess data quality and prepare a clean analytical table; (4) derive evidence-based recommendations for features and models.

**Guiding questions**

| # | Question |
|---|----------|
| Q1 | How are projects and contract value distributed across regions, years and project types? |
| Q2 | How close to the ABC are contracts awarded, and where do the extremes occur? |
| Q3 | How are cost and duration distributed, and are they related? |
| Q4 | Does cost variance differ systematically by project type, region, island group, year or contractor? |
| Q5 | How concentrated is contract value among contractors? |
| Q6 | Which variables and transformations are suitable for a downstream anomaly-detection model? |

---

## 3. Dataset Description

### 3.1 Source and collection method

The data come from the Kaggle dataset *DPWH Flood Control Projects* (bwandowando), which compiles project records published by DPWH on its public flood-control project listings. We used two files: the **raw** file (`dpwh_flood_control_projects.csv`) and a **cleaned** derivative (`dpwh_flood_control_cleaned.csv`) published in a public analysis repository (aquiazores, 2026). We did not do the cleaning ourselves; instead we reconstructed and verified its rules by comparing the two files (Section 4). A related cost-variance dashboard by the same author is referenced in the project proposal. The dataset covers **completed** projects, because every row has an actual completion date.

### 3.2 Size and variables

| File | Rows | Columns |
|------|-----:|--------:|
| Raw | 9,855 | 22 |
| Cleaned (analysis table) | 9,698 | 25 (22 raw + 3 derived) |

The analysis table spans 16 regions, 84 provinces, 1,197 municipalities, 199 district engineering offices, 18 project types and 2,409 distinct contractor name strings. Project start dates run from February 2018 to March 2025.

### 3.3 Data dictionary

| Variable | Type | Description |
|----------|------|-------------|
| `MainIsland` | categorical (3) | Luzon, Visayas or Mindanao |
| `Region` | categorical (16) | Administrative region |
| `Province` | categorical (84) | Province (Metro Manila is treated as one unit) |
| `LegislativeDistrict` | categorical | Legislative district of the project |
| `Municipality` | categorical | Municipality; 621 "Unknown" after cleaning |
| `DistrictEngineeringOffice` | categorical (199) | DPWH office responsible |
| `ProjectId` | identifier | Project identifier |
| `ContractId` | identifier | Contract identifier |
| `ProjectName` | free text | Descriptive name, often with station limits |
| `TypeOfWork` | categorical (18) | Project category (e.g., Revetment, Dike) |
| `FundingYear` | integer | Year of funding (2018–2025) |
| `ApprovedBudgetForContract` (ABC) | numeric, ₱ | Approved budget ceiling for the contract |
| `ContractCost` | numeric, ₱ | Awarded contract cost |
| `StartDate` / `ActualCompletionDate` | date | Project start and actual completion |
| `Contractor` | categorical (2,409) | Contractor name; joint ventures separated by "/" |
| `ContractorCount` | integer (1–3) | Number of contractors on the contract |
| `ProjectLatitude` / `ProjectLongitude` | float | Project coordinates |
| `ProvincialCapital`, `…Latitude`, `…Longitude` | text / float | Provincial capital and its coordinates |
| **`CostVariance`** *(derived)* | numeric, ₱ | `ContractCost − ABC` |
| **`CostVariancePct`** *(derived)* | numeric, % | `CostVariance / ABC × 100` (negative = below the ABC) |
| **`ProjectDurationDays`** *(derived)* | integer | `ActualCompletionDate − StartDate` in days |

### 3.4 Limitations of the dataset

- **No scope data.** Without length, area or volume, cost and duration cannot be normalized by physical size.
- **No ground-truth labels.** The data say nothing about whether a project is actually irregular.
- **Completed projects only.** Later funding years contain only projects that finished quickly enough to be recorded (right-censoring, Section 5.1).
- **Heavy imbalance** in project type, year and contractor activity (Section 5.2).
- **Messy contractor names.** 2,253 rows contain "formerly/for." annotations and 1,313 are joint ventures, so the same company can appear under several strings.
- **ABC is not independent of the bid.** ABC values are highly standardized (Section 5.1), so ABC is closer to a budget ceiling than a project-specific estimate.

---

## 4. Data Cleaning and Preprocessing

### 4.1 Summary of cleaning rules (reconstructed and verified)

The raw and cleaned files were compared row by row. The cleaning pipeline applied the following steps, which match the notes in the published repository (aquiazores, 2026):

| Step | Raw | Action | Result |
|------|----|--------|--------|
| Type conversion | `ApprovedBudgetForContract` and `ContractCost` stored as text | Converted to numeric | 157 and 28 non-numeric values respectively |
| Date conversion | Dates stored as text | Converted to datetime | No unparseable dates |
| Non-numeric ABC rows | 157 rows | **Removed** from the analysis table | 9,855 → 9,698 rows |
| Missing municipality | 666 nulls | Filled with `"Unknown"` | 621 remain in the analysis table (45 were in removed rows) |
| Derived columns | – | Added `CostVariance`, `CostVariancePct`, `ProjectDurationDays` | Verified exact (see below) |

### 4.2 Missing values

- **Municipality** is the only column with nulls in the raw data (666, 6.8%); no other field, including cost, budget and dates, is empty.
- **ABC and cost** appear to be "missing" only because they were stored as text. The 157 non-numeric ABC values are not blanks but annotations: **129 read "Clustered with Contract ID …"** (the project shares a contract and budget with others) and **28 read "MYCA with Project ID …"** (multi-year contracting authority). The 28 non-numeric `ContractCost` values are the same MYCA rows. Because these rows have no project-level ABC, they cannot be given a cost variance and were removed from the analysis table. They still matter for project counts, so any count-based analysis should note that 157 projects (1.6%) are excluded.

### 4.3 Duplicates

- No fully duplicated rows exist in either file.
- The raw file contains **28 repeated `ProjectId` values and 157 repeated `ContractId` values**. These all belong to the clustered and MYCA rows above. After removal, the analysis table has **zero** duplicate `ProjectId` or `ContractId` values, so each row is a unique contract.

### 4.4 Outliers

Outliers were **flagged, not deleted**, because extreme values may be exactly what the later anomaly-detection step needs to find.

| Variable | Rule | Flagged | Comment |
|----------|------|--------:|---------|
| `ContractCost` | IQR (1.5×) on raw scale | 132 (1.4%) | Falls to 59 on the log scale |
| `ProjectDurationDays` | IQR (1.5×) on raw scale | 440 (4.5%) | 71 projects exceed 730 days; 20 exceed 1,000 |
| `CostVariancePct` | IQR is not meaningful (IQR ≈ 1 point) | 1,322 (13.6%) | Domain rule instead: **< −10% or > +5%** → 234 below, 1 above (235 total, 2.4%) |

Notes on specific cases: the longest project lasted 2,012 days; 18 projects lasted under 30 days; the most extreme cost variance is −97.5% (a ₱2.94M contract cost against a ₱118.7M ABC, which is worth verifying as a possible entry error); the minimum contract cost is ₱1.15M and the maximum ₱289.5M.

### 4.5 Type and format checks

- `ProjectDurationDays` was recomputed from the two dates and matches the file exactly (100% of rows); no duration is zero or negative.
- `CostVariance` was recomputed as `ContractCost − ABC` and matches exactly.
- All coordinates lie inside a bounding box around the Philippines (lat 5.8–20.5°N, lon 117.1–126.6°E).
- 342 projects (3.5%) have a `FundingYear` different from the year of `StartDate`, which is plausible for multi-year funding and is left as is.
- Text fields have no leading or trailing whitespace.

---

## 5. Univariate Analysis

### 5.1 Numerical variables

| Variable | Mean | Std | Min | 25% | Median | 75% | 99% | Max | Skew (raw → log) |
|----------|-----:|----:|----:|----:|-------:|----:|----:|----:|-----------------:|
| Contract cost (₱M) | 55.8 | 39.5 | 1.15 | 24.7 | 49.0 | 86.6 | 193.0 | 289.5 | 1.33 → −0.93 |
| Duration (days) | 246.8 | 134.9 | 14 | 161 | 228 | 299 | 692 | 2,012 | 2.55 → −0.43 |
| Cost variance (%) | −1.47 | 6.13 | −97.52 | −1.01 | −0.005 | 0.00 | +1.02 | +7.72 | −8.55 |

![Contract cost distribution](figures/fig01_cost_dist.png)

*Figure 1. Distribution of contract cost.*

**What it answers (Q3):** how large contracts typically are and how evenly they are spread. **Conclusion:** the typical project is ₱49.0M (mean ₱55.8M), and the right skew (1.33) is mild: the largest contract (₱289.5M) is only about six times the median, so cost outliers are few (132 projects, 1.4%). The log panel shows a left shoulder of small projects and sharp spikes instead of a smooth curve, which means budgets are set at standard amounts. **Implication:** cost should be log-transformed before modeling, and raw-peso comparisons would be dominated by the few large contracts.

**Contract cost** is right-skewed with a median of ₱49.0M. The log scale pulls in the tail but shows a left shoulder of small projects and sharp spikes, a sign of standardized budgets rather than a smooth continuous distribution. In fact, the ABC itself is standardized: ₱49M (797 projects exactly) and ₱96.5M (678 exactly) are by far the most common values, and about 19% of all ABCs fall between ₱48M and ₱50M.

![Duration distribution](figures/fig02_duration_dist.png)

*Figure 2. Distribution of project duration.*

**What it answers (Q3):** how long projects take and whether durations are consistent. **Conclusion:** most projects finish in a narrow band (middle 50%: 161–299 days; median 228), but the tail is extreme. The 99th percentile is 692 days while the maximum is 2,012, so duration is far more skewed than cost (2.55 vs 1.33). Only 71 projects exceed 730 days and 20 exceed 1,000, so these are rare cases worth review, although some may be legitimate multi-year works. **Implication:** duration needs a log transform, and long-duration projects should be flagged against peers of the same type rather than against a single national cutoff.

**Duration** is concentrated between about 160 and 300 days (median 228), with a very long right tail: the 99th percentile is 692 days but the maximum is 2,012. The tail projects (e.g., several multi-year projects by the same contractor in Region IV-B) are candidates for review but may be legitimate multi-year works.

![Cost variance distribution](figures/fig03_variance_dist.png)

*Figure 3. Distribution of cost variance (%).*

**What it answers (Q2):** how close contracts are awarded to their approved budget (ABC). **Conclusion:** the distribution is a spike at zero with a one-sided left tail. About 82% of projects fall between 0% and −3% (including 18.2% exactly at the ABC), only 7.9% are above the ABC, and just 234 projects (2.4%) are more than 10% below it. Because the ABC acts as a ceiling, overruns are almost absent (max +7.7%), so any anomaly in this variable can only be a deep under-bid. The mean (−1.47%) is misleading since it is pulled down by the tail while the median is about 0%. **Implication:** use medians, percentiles and ratios instead of means, and expect an anomaly model to focus on the left tail.

**Cost variance** is the most unusual variable. It is a spike at (or just under) zero with a long, thin left tail. Quantiles: 1% = −33.3%, 5% = −5.0%, 25% = −1.0%, 50% ≈ 0%, 75% = 0%, 99% = +1.0%. The contract-to-ABC ratio has a median of 0.99995 and a 95th percentile of 1.000003, so for most projects the ratio is practically 1. Exactly 1,766 projects (18.2%) have zero variance. Bidding **above** the ABC is nearly impossible in the data (max +7.7%, only one project above +5%). This is consistent with the ABC acting as a legal ceiling in public procurement, so under-bidding is the only direction in which anomalies can occur.

Following the thresholds used in the published cleaning notes (aquiazores, 2026) for reading cost variance:

| Band | Projects | Share |
|------|---------:|------:|
| Above ABC (> 0%) | 769 | 7.9% |
| Exactly at ABC (0%) | 1,766 | 18.2% |
| 0% to −3% below | 6,173 | 63.7% |
| −3% to −10% below | 756 | 7.8% |
| More than 10% below | 234 | 2.4% |

**Funding year.** Counts are 2018: 7; 2019: 3; 2020: 34; 2021: 576; 2022: 3,280; 2023: 3,419; 2024: 2,344; 2025: 35. Median duration falls steadily from 286 days (2021) to 187 days (2024). This is partly an artifact of right-censoring: only projects that have already completed are in the data, so recent cohorts are biased toward short projects. Years with fewer than about 35 projects (2018–2020 and 2025) are too small for trend statements.

![Funding year counts](figures/fig06_year_counts.png)

*Figure 4. Number of projects by funding year.*

**What it answers (Q1):** whether the years are evenly represented. **Conclusion:** they are not. 2022–2024 hold 93% of projects (9,043 of 9,698) and 2021 adds another 6%, whereas 2018–2020 and 2025 have only 3–35 projects each. **Implication:** year-by-year trends are reliable only for 2021–2024, and early or late years should be reported as too small to interpret.

### 5.2 Categorical variables

![Project type counts](figures/fig04_type_counts.png)

*Figure 5. Number of projects by project type.*

**What it answers (Q1, Q6):** whether every project type has enough data for its own model. **Conclusion:** one type (Flood Mitigation Structure) accounts for 64.5% of rows, eight types have at least 100 projects, and the other ten together have only 78. **Implication:** a single pooled model would mostly describe one type, so stratified models are justified for the eight large types, and the small types should be pooled as "Other" and treated as low-confidence.

**Project type (18 categories, heavily imbalanced).** *Construction of Flood Mitigation Structure* alone has 6,253 projects (64.5%). Next are Slope Protection (737), Revetment (731), Drainage Structure (664), Rehabilitation of Flood Control Structure (628), Dike (224), Rehabilitation of Drainage Structure (214) and Flood Mitigation Facility (169). The remaining **10 types together have only 78 projects**, and five of them have 1–5 rows each.

![Region counts](figures/fig05_region_counts.png)

*Figure 6. Number of projects by region.*

**What it answers (Q1):** where flood-control projects are concentrated. **Conclusion:** Region III is the largest (1,617 projects, 16.7% of the total and 18.1% of contract value), followed by NCR (1,057), and Luzon holds 67.8% of all projects. Region IX is the smallest with 132 projects. **Implication:** regional rates for small regions, such as Region IX's 12.9% extreme-variance share, rest on few projects and should be read cautiously, and the map dashboard will be much denser in Luzon.

**Geography.** Luzon has 6,575 projects (67.8%), Visayas 1,628 and Mindanao 1,495. Region III is the largest (1,617 projects, 16.7%, and the largest value at ₱98.0B, 18.1% of the total), followed by the National Capital Region (1,057), Region I (843), Region IV-A (813) and Region V (782). Region IX is the smallest (132). By province, Metro Manila (1,057), Bulacan (668), Cebu (414), Isabela (337) and Pangasinan (305) lead.

![Contractors](figures/fig07_contractors.png)

*Figure 7. Contractor activity: top contractors and distribution of projects per contractor.*

**What it answers (Q5):** whether work is spread across many contractors or held by a few. **Conclusion:** the left panel shows that even the most active contractor handles only 113 projects (1.2% of the total). The right panel shows a long tail: 48% of the 2,409 contractor names have a single project and 65% have two or fewer. **Implication:** contractor-level anomaly models are not feasible because there is too little data per contractor, so contractor should be used for post-hoc ranking and filtering only. Name variants and joint ventures also mean that these counts are approximate.

**Contractors.** There are 2,409 contractor strings, but 1,165 (48%) have a single project and 1,574 (65%) have two or fewer; the median is 2. The most active are Legacy Construction (113 projects), QM Builders (88), Alpha & Omega (84), St. Timothy (83) and Sunwest (67). Most contracts have one contractor; 1,313 (13.5%) involve two or three in a joint venture.

---

## 6. Bivariate and Multivariate Analysis

### 6.1 Correlation analysis

Spearman rank correlation is used because every numeric variable is skewed.

![Correlation heatmap](figures/fig09_corr.png)

*Figure 8. Spearman correlation heatmap.*

**What it answers (Q3, Q6):** which variables move together and which carry independent information. **Conclusion:** the only moderate relationships are cost with duration (ρ = 0.39), cost with contractor count (0.26, larger contracts are more often joint ventures) and cost with cost variance (0.25, small contracts account for the deep under-bids). Cost variance has |ρ| < 0.07 with location, year and duration, and the strong latitude–longitude value (−0.77) only reflects the shape of the archipelago. **Implication:** no pair is strong enough to cause redundancy, so cost, duration and variance each add information, but cost variance cannot be predicted from simple attributes, which is why an unsupervised multivariate method is needed.

| Pair | Spearman ρ | Reading |
|------|----------:|---------|
| log cost – log duration | +0.39 | Bigger projects take longer, but only moderately (Pearson on raw values is 0.29) |
| log cost – contractor count | +0.26 | Larger contracts are more often joint ventures |
| log cost – cost variance % | +0.25 | Larger contracts sit closer to zero variance; small contracts account for the deep under-bids (|variance| vs log cost: −0.26) |
| log duration – funding year | −0.32 | Reflects right-censoring (shorter projects in recent cohorts) |
| latitude – longitude | −0.77 | An artifact of the archipelago's NE–SW geography; not meaningful |
| cost variance % – everything else | |ρ| < 0.07 | Cost variance is essentially unrelated to location, year or duration |

![Cost vs duration](figures/fig12_cost_vs_duration.png)

*Figure 9. Contract cost vs duration (random sample of 4,000 projects, log axes, coloured by cost variance).*

**What it answers (Q3):** whether bigger contracts reliably take longer. **Conclusion:** only loosely. The cloud is wide and diffuse (ρ = 0.39), so projects of similar duration can differ in cost by an order of magnitude. The deep under-bids (dark points) are mostly lower-cost projects: the 235 extreme projects have a median cost of ₱29.4M against ₱49.0M overall, with ordinary durations (242 vs 228 days). **Implication:** neither cost nor duration alone identifies unusual projects, so a ratio such as cost-per-day, compared within project type, is the more suitable feature.

The cost–duration scatter shows a wide, diffuse cloud rather than a tight relationship, which supports using **cost per day relative to project type** rather than raw cost and duration separately.

### 6.2 Feature vs. target relationships

The dataset has no labeled target. For EDA purposes, **`CostVariancePct`** is treated as the outcome of interest, because it is the one measure of how far a project departs from its budget. Kruskal–Wallis tests (rank-based, robust to the skew) show that cost variance differs significantly across groups:

| Factor | H | p-value |
|--------|--:|--------:|
| Region (16) | 658.8 | < 1e-129 |
| Project type (8 largest) | 210.6 | < 1e-41 |
| Funding year (2021–2024) | 49.6 | < 1e-10 |
| Island group (3) | 26.8 | 1.6e-6 |

These p-values are very small partly because the sample is large, and medians are almost all near 0%, so the groups differ mainly in their **tails and the share of exact/over-ABC awards**, not in typical values. Region is by far the strongest factor, followed by project type.

### 6.3 Group comparisons

**By region.**

![Mean and median variance by region](figures/fig11_variance_by_region.png)

*Figure 10. Mean and median cost variance by region.*

**What it answers (Q4):** whether regions differ in how far contracts fall below the ABC. **Conclusion:** the gap between the bars (mean) and the dots (median) is the key. Region V has the lowest mean (−4.45%) but a median of 0%, so its result comes from a few extreme under-bids, not from a shift of typical projects. NCR is different: its mean (−1.76%) and median (−1.53%) are both negative, so the whole region is awarded below the ABC. **Implication:** region is the strongest factor for cost variance (Kruskal–Wallis H = 659), but the regional differences are mainly in tails and award practices, so mean comparisons alone would mislead.

| Region | Projects | Mean var. % | Median var. % | Exact-ABC % | Over-ABC % |
|--------|---------:|------------:|--------------:|------------:|-----------:|
| Region V | 782 | −4.45 | 0.00 | 25.3 | 9.2 |
| Region IX | 132 | −3.26 | −0.14 | 11.4 | 5.3 |
| Region IV-B | 491 | −2.50 | 0.00 | 0.8 | 13.4 |
| Region X | 426 | −2.16 | 0.00 | 42.0 | 2.4 |
| Region XII | 291 | −2.15 | −0.07 | 9.3 | 4.1 |
| National Capital Region | 1,057 | −1.76 | **−1.53** | 3.9 | 10.1 |
| Region III | 1,617 | −0.68 | 0.00 | 8.4 | 16.9 |
| Region VII | 614 | −0.35 | 0.00 | 38.0 | 0.5 |
| Region XI | 344 | −0.44 | 0.00 | 48.0 | 0.3 |
| Cordillera (CAR) | 347 | −1.22 | 0.00 | 16.7 | **24.8** |

Region V has the lowest mean variance, but its **median is zero**; the mean is driven by a handful of deep under-bids (e.g., −97.5%, −90.9% and −89.7% in Albay). NCR is unusual in that its *typical* project is awarded about 1.5% below the ABC. Exact-ABC awards vary enormously, from 0.8% (Region IV-B) to 48% (Region XI), which suggests different local bidding behaviors or reporting practices.

![Under, exact and over ABC by region](figures/fig14_status_by_region.png)

*Figure 11. Share of projects under, exactly at, or over the ABC by region.*

**What it answers (Q2, Q4):** how award patterns differ across regions. **Conclusion:** the mix varies a lot: exact-ABC awards range from 0.8% (Region IV-B) to 48% (Region XI), and over-ABC awards from 0.3% (Region XI) to 24.8% (CAR). Such large differences are unlikely to come from project characteristics alone and point to regional differences in bidding behavior, ABC-setting or reporting. **Implication:** region should be used as context when explaining a flag, and the figure is descriptive only, not evidence of misconduct.

**By project type.**

![Cost variance by project type](figures/fig10_variance_by_type.png)

*Figure 12. Cost variance by project type (boxplots).*

**What it answers (Q4):** whether some project types are awarded further from the ABC than others. **Conclusion:** the medians of all types are near 0%, so the typical project is similar everywhere, but the spread differs. Rehabilitation (std 7.7% and 5.7%), drainage (6.9%) and flood-mitigation structures (6.5%) have wider tails than revetment (3.3%), slope protection (3.7%) and dike (3.9%). **Implication:** an anomaly threshold on cost variance should be type-specific, since the same deviation from the ABC is more unusual for a revetment (std 3.3%) than for rehabilitation work (std 7.7%).

| Project type | n | Median cost (₱M) | Median days | Mean var. % | Std |
|--------------|--:|----------------:|-----------:|-----------:|----:|
| Flood Mitigation Structure | 6,253 | 49.0 | 235 | −1.50 | 6.52 |
| Slope Protection | 737 | 49.5 | 211 | −1.33 | 3.68 |
| Revetment | 731 | 62.7 | 266 | −0.68 | 3.34 |
| Drainage Structure | 664 | **9.8** | 179 | −1.98 | 6.92 |
| Rehab: Flood Control Structure | 628 | 48.9 | 220 | −1.81 | 7.67 |
| Dike | 224 | 49.0 | 200 | −0.89 | 3.90 |
| Rehab: Drainage Structure | 214 | 11.4 | 179 | −2.31 | 5.70 |

Rehabilitation and drainage categories show the widest variance (std 5.7–7.7 vs 3.3–3.9 for revetment, slope protection and dike), though the average gap is small. Drainage projects are about five times cheaper than most structures.

![Cost per day by project type](figures/fig17_cpd_by_type.png)

*Figure 13. Cost per day by project type (log scale).*

**What it answers (Q3, Q6):** whether projects of different types can be compared on cost and duration without adjustment. **Conclusion:** they cannot. Median cost-per-day is about ₱60k for drainage and ₱74k for drainage rehabilitation, versus about ₱217k for flood-mitigation structures, ₱234k for revetments, ₱269k for slope protection and ₱289–306k for dikes and facilities. **Implication:** this is the strongest evidence for stratified modeling, because a pooled model would flag many ordinary drainage projects as "cheap" only because of their type.

The strongest argument for stratified modeling is **cost per day**. The median is ≈ ₱60k per day for drainage and ≈ ₱74k for drainage rehabilitation, versus ≈ ₱217k for flood-mitigation structures, ₱234k for revetments, ₱269k for slope protection and ₱289–306k for dikes and facilities. A single pooled model would call most drainage projects "unusually cheap" for the wrong reason. Cost differs across types as well (Kruskal–Wallis H = 1,068), as does duration (H = 230).

**By year.**

![Year trend](figures/fig13_year_trend.png)

*Figure 14. Mean cost variance and median duration by funding year (2021–2024).*

**What it answers (Q4):** whether awards or project durations changed over time. **Conclusion:** awards moved closer to the ABC (mean variance from −3.15% to −0.74%) and median duration fell from 286 to 187 days. However, the data include only completed projects, so recent cohorts are biased toward short projects, and the 2021 mean is dominated by a few extreme under-bids. **Implication:** the figure does not show that procurement improved, and the trend should be reported as suggestive and affected by right-censoring.

Among the four well-populated years, mean variance moves from −3.15% (2021) and −1.91% (2022) to −1.26% (2023) and −0.74% (2024), i.e., awards drift closer to the ABC over time. Before reading this as improved procurement, note the censoring caveat above and that the 2021 mean is dominated by a few extreme under-bids.

**By contractor (top 10 by project count).**

| Contractor | n | Mean var. % | Over-ABC % | Exact-ABC % |
|-----------|--:|------------:|-----------:|------------:|
| Legacy Construction | 113 | −0.50 | 2.7 | 41.6 |
| QM Builders | 88 | −0.05 | 0.0 | 44.3 |
| Alpha & Omega | 84 | −1.48 | 6.0 | 26.2 |
| St. Timothy | 83 | −1.60 | 21.7 | 12.0 |
| Sunwest | 67 | −0.56 | 29.9 | 19.4 |
| Royal Crown Monarch | 56 | −0.82 | 14.3 | 12.5 |
| Wawao Builders | 53 | −0.55 | 41.5 | 1.9 |
| L.R. Tiqui | 52 | −1.09 | 21.2 | 0.0 |
| Triple 8 | 52 | −2.35 | 3.8 | 21.2 |
| Centerways | 52 | **−6.01** | 0.0 | 26.9 |

All ten have a **median variance of about 0%**; Centerways' mean of −6.01% comes from five projects in the extreme-variance group and a standard deviation of 16.95. The over-ABC share varies widely (0% to 41.5%), but these are descriptive patterns in cost only and are **not evidence of wrongdoing**; the dataset has no information on quality, completion or compliance.

**Contractor concentration.**

![Concentration curve](figures/fig08_concentration.png)

*Figure 15. Concentration of contract value among contractors.*

**What it answers (Q5):** how unequally contract value is shared. **Conclusion:** the curve sits clearly above the diagonal (equal sharing), so value is concentrated: the top 1% of contractors (24 firms) hold 18.8% of total value and 138 contractors (about 6%) account for half of it. Still, no single firm holds more than about 1.5%, and the top 15 hold 13.6%. **Implication:** concentration exists but is moderate in this dataset, and it cannot be compared directly with the press claims about 15 contractors because the ranking basis differs and contractor names (aliases, joint ventures) are not entity-resolved.

Total contract value is ₱541.6B. The 10 largest contractors by value (Sunwest, Legacy, QM Builders, Alpha & Omega, St. Timothy, Royal Crown Monarch, L.R. Tiqui, MG Samidan, Wawao and Hi-Tone) hold **10.3%** of it and the top 15 hold **13.6%**; the top 1% of contractors (24 firms) hold 18.8%, and 138 contractors account for half of all value. This is clearly concentrated relative to 2,409 contractors, but a direct comparison to the press claims about 15 contractors is **not** appropriate: the ranking base, project scope and handling of joint ventures and alias names differ, and contractor names here are not entity-resolved.

**Extreme-variance projects.**

![Extreme projects by region](figures/fig15_extreme_by_region.png)

*Figure 16. Extreme cost-variance projects (< −10% or > +5%) by region.*

**What it answers (Q2):** where the unusual under-bids occur. **Conclusion:** they cluster geographically: Region V has the most (60, or 7.7% of its projects) while Region IX has the highest rate (17 projects, 12.9%), followed by Region IV-B (6.7%). Flood Mitigation Structure is slightly over-represented among them (74.5% vs 64.5% of all projects). **Implication:** these regions are the natural first places to check for data-entry issues or scope reductions, and an anomaly model that flags them is plausible, but it should show that flags are not simply a proxy for region.

Of the 235 extreme-variance projects, Region V has 60 (7.7% of its own projects), Region IV-B 33 (6.7%), Region IV-A 26, Region IX 17 (**12.9%** of its projects, the highest rate) and Region X 15. Repeat contractors in this group include Ramarplus (7), St. Timothy (5), Centerways (5), Muntopar (4) and Jormand (4).

---

## 7. Key Findings and Insights

1. **Awards cluster at the ABC ceiling.** The median cost variance is ≈ 0%; 73.9% of projects are under, 18.2% exactly at, and 7.9% above the ABC. Cost overruns relative to the ABC are essentially absent (max +7.7%).
2. **Anomaly-relevant behavior lives in a thin left tail.** 235 projects (2.4%) are extreme, nearly all deep under-bids, and the three largest are in Albay (Region V) with −89% to −98% variance. These need verification: they may be data-entry errors, scope reductions or genuinely aggressive bids.
3. **Region matters most for cost variance.** It is the strongest differentiator (H = 659), with very different exact-ABC rates (0.8% to 48%) and over-ABC rates (0.3% to 24.8%). NCR is the only region whose *typical* project is below the ABC (median −1.5%).
4. **Project type drives cost and cost-per-day, not variance.** Median cost-per-day is ≈ ₱60k for drainage vs ≈ ₱217–306k for other structures. Without stratification, project type would be mistaken for abnormality.
5. **The ABC is standardized.** About one in five ABCs sits at ₱48–50M, with spikes at exactly ₱49M and ₱96.5M. Cost variance therefore measures the bid discount from a standard ceiling, not a deviation from a project-specific estimate.
6. **Data are heavily imbalanced** by type (64.5% in one class; 10 types total 78 rows), by year (93% in 2022–2024) and by contractor (48% of contractors have one project).
7. **Time trends are unreliable.** Rising award closeness to the ABC and shrinking durations from 2021 to 2024 are confounded by right-censoring and the thin early years.
8. **Contract value is concentrated but not extremely so in this dataset.** The top 15 contractors hold 13.6% of the value, and no single contractor holds more than about 1.5%.

---

## 8. Implications and Next Steps

### 8.1 Feature selection

| Decision | Features / treatment | Reason |
|----------|----------------------|--------|
| **Core modeling features** | Cost ratio (`ContractCost/ABC`), log cost, log duration, **cost-per-day divided by the type median** | Scale-free; address the skew and the type differences found in Sections 5–6 |
| **Context / filter only** | Region, province, municipality, year, island, coordinates | Used for map filters and for explanation text, not as raw model inputs |
| **Use with care** | `ContractorCount`, `FundingYear` | Count correlates with cost (ρ = 0.26); year is confounded by censoring |
| **Drop from the model** | `ProjectId`, `ContractId`, `ProjectName`, provincial capital fields, `LegislativeDistrict` | Identifiers, free text or high-cardinality duplicates of geography |
| **Do not use as a feature** | Contractor identity | 48% of contractors have one project, so there is too little data per contractor; use only for post-hoc ranking |
| **Remove redundancy** | `CostVariance` (₱) | Absolute peso variance depends on project scale; the percentage or ratio is better |

### 8.2 Modeling recommendations

1. **Stratify by project type.** The eight types with at least 100 projects (6,253 / 737 / 731 / 664 / 628 / 224 / 214 / 169) can each have a model. The 10 minor types (78 projects) should be pooled into an "Other" group and flagged as low-confidence, or scored against a pooled model.
2. **Expect an extremely peaked cost-ratio feature.** Because most ratios are ≈ 1.000, the isolation score will be driven by the tail. Use a low contamination setting (about 1–3%, in line with the 2.4% extreme share) and do not interpret the score as a probability.
3. **Prefer cost-per-day relative to type** as the second key feature, since cost, duration and cost variance are only weakly related (|ρ| ≤ 0.39).
4. **Treat the ABC carefully.** Because ABCs are standardized, add a flag for "ABC at a standard value" or analyze under-bids relative to the standard ceiling.
5. **Explain flags with percentiles.** Report per-feature percentile rank against the type median (the proposal's "3.2× the median for this type" format) and, if time allows, SHAP values.
6. **Evaluate without labels.** Check that flags are spread across types and regions proportionally (Region V and IX will legitimately be over-represented), and compare the top flags with publicly reported cases.
7. **Keep the 157 excluded rows out of the model but available to the map**, with a "no ABC available" label, so counts stay complete.
8. **Standardize contractor names** (strip "FORMERLY…", split "/" joint ventures) before any contractor-level ranking.

---

## 9. Conclusion and Limitations

This EDA shows that DPWH flood-control contracts in this dataset are tightly anchored to their approved budgets, with a small number of deep under-bids forming the main statistical anomaly. The data are dominated by one project type, three funding years and a long tail of one-off contractors, and ABC values are standardized. These properties make a pooled, raw-peso anomaly model unreliable, and they support the proposal's plan of ratio-based features and per-type stratification.

**Limitations.**

- The data cover completed projects only, so conclusions about "all" flood-control spending, including ghost or unfinished projects, cannot be drawn.
- There is no physical scope data and no ground-truth labels, so "unusual" means statistically unusual only, not irregular or improper.
- 157 clustered and MYCA projects (1.6%) lack a project-level ABC and are excluded from cost-variance analysis.
- The cleaning was reconstructed from a published derivative rather than performed by us, though the rules were verified against the raw data.
- Contractor names are not entity-resolved; concentration and ranking figures may be understated or overstated.
- Year and duration trends are affected by right-censoring and small early cohorts (2018–2020, 2025).
- Statistical significance is inflated by sample size; effect sizes are small relative to the spread within groups.
- Descriptive differences between regions or contractors are not evidence of misconduct.

---

## 10. References

aquiazores. (2026). *DPWH flood control projects — cost variance analysis (2021–2024)* [GitHub repository; cleaning notebook, cleaned dataset and README]. https://github.com/aquiazores/dpwh-flood-control-analysis

aquilarozeusazores. (n.d.). *DPWH flood control projects – Philippines* [Data set]. Kaggle. https://www.kaggle.com/datasets/aquilarozeusazores/dpwh-flood-control-projects-philippines

bwandowando. (n.d.). *DPWH flood control projects* [Data set]. Kaggle. https://www.kaggle.com/datasets/bwandowando/dpwh-flood-control-projects

Journal News. (n.d.). *Tulfo wants cases filed vs ghost, substandard flood control contractors, erring DPWH contractors*. People's Journal. https://journalnews.com.ph/?p=319543

Philstar. (2025, August 11). *15 contractors corner P100 billion flood control projects, audit shows*. https://www.philstar.com/headlines/2025/08/11/2464733/15-contractors-corner-p100-billion-flood-control-projects-audit-shows

Presidential Communications Office. (2025). *PBBM: 20% of flood control projects worth P100B went to only 15 contractors*. https://pco.gov.ph/news_releases/pbbm-20-of-flood-control-projects-worth-p100b-went-to-only-15-contractors/

---

## 11. Appendix

### A. Additional figures

**Project coordinates** (no geocoding is needed; the map can use these directly):

![Project coordinates](figures/fig16_coords.png)

*Figure A1. Project coordinates.*

**What it answers (Section 4.5, Deployment):** whether the coordinates are usable for the map. **Conclusion:** all 9,698 points fall within the Philippines and trace the main island groups, with dense clusters around Metro Manila and Central Luzon. **Implication:** no geocoding is needed, but the dashboard needs marker clustering or zoom levels to avoid overplotting in Luzon.

### B. Reproducible code

The full scripts are included in the package as `code/eda.py` (statistics) and `code/figs.py` (figures). The core steps are:

```python
import pandas as pd, numpy as np
from scipy import stats

raw = pd.read_csv("dpwh_flood_control_projects.csv")
df  = pd.read_csv("dpwh_flood_control_cleaned.csv")

# 1. Verify the cleaning rules
abc = pd.to_numeric(raw.ApprovedBudgetForContract, errors="coerce")
print(abc.isna().sum())                                   # 157 non-numeric ABC
print(raw[abc.isna()].ApprovedBudgetForContract.str[:25].value_counts())  # Clustered / MYCA
print(raw.ProjectId.duplicated().sum(), raw.ContractId.duplicated().sum())  # 28, 157
print(df.ProjectId.duplicated().sum(), df.ContractId.duplicated().sum())    # 0, 0

# 2. Verify derived columns
df["Start"] = pd.to_datetime(df.StartDate)
df["End"]   = pd.to_datetime(df.ActualCompletionDate)
assert (df.ProjectDurationDays == (df.End - df.Start).dt.days).all()
assert np.allclose(df.CostVariance, df.ContractCost - df.ApprovedBudgetForContract)

# 3. Outliers
def iqr_outliers(s):
    q1, q3 = s.quantile([.25, .75]); i = q3 - q1
    return int(((s < q1 - 1.5*i) | (s > q3 + 1.5*i)).sum())
for c in ["ContractCost", "ProjectDurationDays"]:
    print(c, iqr_outliers(df[c]), iqr_outliers(np.log(df[c])))
extreme = df[(df.CostVariancePct < -10) | (df.CostVariancePct > 5)]   # 235 rows

# 4. Group tests and correlations
groups = [g.CostVariancePct.values for _, g in df.groupby("Region")]
print(stats.kruskal(*groups))
df["logC"] = np.log(df.ContractCost); df["logD"] = np.log(df.ProjectDurationDays)
print(df[["logC", "logD", "CostVariancePct", "FundingYear",
          "ContractorCount", "ProjectLatitude", "ProjectLongitude"]].corr("spearman"))

# 5. Candidate modeling features (Section 8)
df["cost_ratio"] = df.ContractCost / df.ApprovedBudgetForContract
df["cpd"]        = df.ContractCost / df.ProjectDurationDays
df["cpd_rel"]    = df.cpd / df.groupby("TypeOfWork").cpd.transform("median")
```

### C. Minor project types (pooled as "Other")

| Type | Projects |
|------|---------:|
| Rehabilitation / Major Repair of Slope Protection Structure | 39 |
| Rehabilitation / Major Repair of Flood Mitigation Facility | 12 |
| Construction of Groundsill | 12 |
| Construction of Retarding Basin | 5 |
| Construction of Spur Dike | 3 |
| Construction of Waterway | 2 |
| Construction of Cutoff Channel | 2 |
| Upgrading of Drainage Structure | 1 |
| Repair/Maintenance of Flood Control Structures | 1 |
| Embankment | 1 |
