# Registry files (loaded automatically)

Put exported or compiled trial-registry files here. The dashboard loads them on start, on **Run now** and every 15 minutes, but only when a file is new or has changed.

| File name starts with | Registry | Formats |
|---|---|---|
| `cde` or `china` | China Drug Trials (NMPA / CDE), e.g. `cde-2026-11.xlsx` | .csv, .xlsx, .xls |
| `ictrp` | WHO ICTRP export, incl. ChiCTR (from trialsearch.who.int) | .csv, .xlsx, .xml |

Columns are matched by their headings – e.g. *CTR number*, *Drug name*, *Former drug name*, *Trial title*, *Protocol number*, *Phase*, *Sponsor*, *First subject signed consent*, *First subject enrolled*, *Subjects enrolled*, *Status* (Chinese headings such as 登记号, 药物名称, 申办者 also work). The only required column is the trial ID (CTR number / TrialID).

- Each record becomes a trial for every profile whose drugs it mentions, compared with ClinicalTrials.gov (same protocol number → "China started earlier" flag).
- Imported records are never alerted or emailed.
- Only trial fields are kept; contact names and emails in exports are ignored.
- Files here are not uploaded to GitHub.
