# Marketing Data Pipeline

[![CI](https://github.com/Desmond-Ed/marketing-data-pipeline/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Desmond-Ed/marketing-data-pipeline/actions/workflows/ci.yml)
[![Scheduled Pipeline](https://github.com/Desmond-Ed/marketing-data-pipeline/actions/workflows/pipeline.yml/badge.svg)](https://github.com/Desmond-Ed/marketing-data-pipeline/actions/workflows/pipeline.yml)
[![Live Dashboard](https://img.shields.io/badge/Live%20Dashboard-Looker%20Studio-4285F4?logo=googleanalytics&logoColor=white)](https://datastudio.google.com/reporting/f517ada2-4800-4078-92be-2926c07fe757)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A production-minded Node.js ETL pipeline that extracts HubSpot CRM contacts, validates and deduplicates records behind automated quality gates, loads privacy-minimized daily partitions into Google BigQuery, builds SQL reporting models, and publishes aggregate-only metrics to Google Sheets for a Looker Studio dashboard.

**[View Live Looker Studio Dashboard](https://datastudio.google.com/reporting/f517ada2-4800-4078-92be-2926c07fe757)** *(synthetic/test data)*

![Marketing Pipeline Dashboard](docs/screenshots/marketing-pipeline-dashboard.png)

## Architecture

```mermaid
flowchart LR
  HS["HubSpot CRM API<br/>(Paginated Contacts)"]
  ETL["Node.js ETL<br/>Extract · Validate · Dedupe<br/>SHA-256 Email Hash · Quality Gates"]
  BQBase["BigQuery Base Tables<br/>contacts (daily partition)<br/>contact_rejects (daily partition)<br/>pipeline_runs (append-only)"]
  BQSql["BigQuery SQL Models<br/>rpt_leads_by_source_daily<br/>rpt_funnel"]
  Sheets["Google Sheets<br/>Aggregate Tabs Only<br/>(No PII or IDs)"]
  Looker["Looker Studio<br/>Marketing & Pipeline<br/>Health Dashboard"]
  GHA["GitHub Actions<br/>Daily 05:15 UTC + Step Summary"]

  GHA -.->|triggers| ETL
  HS -->|429/5xx retry + backoff| ETL
  ETL -->|NDJSON WRITE_TRUNCATE| BQBase
  BQBase -->|CREATE OR REPLACE| BQSql
  BQSql -->|typed batchUpdate| Sheets
  BQBase -->|aggregate run metrics| Sheets
  Sheets --> Looker
```

The dashboard uses Google Sheets as its Looker Studio connector. Publishing only pre-aggregated reporting columns from BigQuery keeps direct warehouse credentials out of the BI layer and prevents contact-level records from reaching the dashboard.

## Verified Status

- **Automated tests:** 19 Vitest unit tests across 5 test suites covering contact validation/hashing, HubSpot pagination and retry/backoff, dry-run BigQuery isolation, Sheets batch publishing, and CLI/Markdown run summaries.
- **Scheduled execution:** Daily GitHub Actions workflow (`05:15 UTC`) is active and verified passing across consecutive scheduled runs.
- **Observed synthetic run:** 302 records extracted, 287 accepted contacts loaded, 15 rejected (`missing_email`, 5.0% reject rate vs. 20.0% gate), 208 daily lead rows, 50 funnel rows, and 25+ run-history rows published.
- **Observability:** Structured NDJSON logs on `stdout`, human-readable terminal run summary on `stderr`, and an automatic Markdown Job Summary in GitHub Actions (`$GITHUB_STEP_SUMMARY`).

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Runtime & Testing** | Node.js `>=20` (ES Modules), Vitest |
| **Source** | HubSpot CRM v3 Contacts API (cursor pagination + `Retry-After` / exponential backoff) |
| **Warehouse & Modeling** | Google BigQuery (`@google-cloud/bigquery`, day-partitioned NDJSON loads, GoogleSQL report models) |
| **BI Publishing & Visualization** | Google Sheets API v4 (`googleapis`), Looker Studio |
| **CI/CD & Scheduling** | GitHub Actions (`ci.yml` on push/PR, `pipeline.yml` daily at `05:15 UTC` + manual dispatch) |

## Published Reporting Layer

| Sheets Tab | BigQuery Source | Published Columns (Aggregate Only) |
| :--- | :--- | :--- |
| `Leads by day` | `rpt_leads_by_source_daily` | `signup_date`, `lead_source`, `leads`, `lead_source_label`, `snapshot_date`, `refreshed_at` |
| `Funnel` | `rpt_funnel` | `lifecycle_stage`, `stage_order`, `lead_source`, `contacts`, `lifecycle_stage_label`, `lead_source_label`, `snapshot_date`, `refreshed_at` |
| `Pipeline runs` | `pipeline_runs` | `started_at`, `snapshot_date`, `status`, `rows_extracted`, `rows_loaded`, `rows_rejected`, `duration_ms`, `reject_rate`, `duration_sec`, `is_success` |

Human-readable display labels (`lead_source_label`, `lifecycle_stage_label`), freshness watermarks (`snapshot_date`, `refreshed_at`), and KPI helper columns (`reject_rate`, `duration_sec`, `is_success`) are computed upstream in BigQuery SQL so Looker Studio charts require minimal calculated fields.

## Repository Structure

```text
├── .github/workflows/   # CI (vitest) and daily scheduled pipeline workflow
├── docs/                # Architecture handoff report and dashboard screenshot
├── scripts/             # BigQuery table setup and synthetic HubSpot seed helpers
├── sql/                 # BigQuery GoogleSQL reporting models (rpt_*)
├── src/
│   ├── bigquery/        # Schemas, NDJSON partition loader, SQL model runner
│   ├── hubspot/         # HTTP client with retry/backoff and paginated extractor
│   ├── reports/         # Typed Google Sheets aggregate publisher
│   ├── transform/       # Email validation, deduplication, SHA-256 hashing, source normalization
│   ├── config.js        # Environment validation
│   ├── logger.js        # Structured NDJSON logger
│   ├── summary.js       # Human-readable CLI summary and GitHub Actions Step Summary
│   └── run.js           # Pipeline orchestrator and quality gates
└── tests/               # Mocked Vitest unit tests (no live API calls)
```

## Local Setup

### Requirements

- Node.js 20 or newer
- A HubSpot private app token
- A Google Cloud project with BigQuery enabled
- A Google service account (with BigQuery access, plus Sheets access if publishing reports)
- Optional: a Google spreadsheet with `Leads by day`, `Funnel`, and `Pipeline runs` tabs shared with the service account

### Install and Test

```powershell
npm ci
Copy-Item .env.example .env
npm test
```

Configure `.env` with your HubSpot token and BigQuery project ID. Keep `.env` and service-account keys out of Git.

### Run the Pipeline

Start with a dry run (reads HubSpot and enforces quality gates, skips all BigQuery and Sheets calls):

```powershell
$env:DRY_RUN='1'
npm run pipeline
Remove-Item Env:DRY_RUN
```

Then initialize BigQuery tables and run the full load:

```powershell
npm run setup:bq
npm run pipeline
```

## GitHub Actions Configuration

Configure these repository secrets and variables before enabling scheduled runs:

- **Secret `HUBSPOT_TOKEN`** — HubSpot private app token
- **Secret `GCP_SA_KEY`** — Google service-account JSON
- **Variable `GCP_PROJECT_ID`** — Google Cloud project ID
- **Optional Variable `REPORT_SHEET_ID`** — Google Sheets ID containing `Leads by day`, `Funnel`, and `Pipeline runs` tabs (shared with the service account email)

If `REPORT_SHEET_ID` is unset, the BigQuery ETL pipeline runs normally and skips Sheets publishing. When configured, a Sheets publishing error fails the workflow after the BigQuery run record is written.

## Data Quality & Privacy Controls

- **Empty-extract gate:** Fails the run if HubSpot returns zero contacts.
- **Reject-rate gate:** Fails the run if more than 20% of extracted contacts are rejected (`missing_email`, `invalid_email`, or `duplicate_email`).
- **Email minimization:** Raw email addresses are never stored. Accepted contacts store a SHA-256 email hash (pseudonymous, not anonymous) and email domain.
- **Partition idempotency:** `contacts` and `contact_rejects` use daily BigQuery partitions replaced via `WRITE_TRUNCATE` (and explicit partition deletion on zero-row loads).
- **Aggregate-only BI boundary:** Google Sheets receives aggregate counts and run metadata only — raw emails, email hashes, HubSpot contact IDs, and raw error strings are excluded.
- **Synthetic data:** Designed for synthetic/test contacts; do not run against unauthorized personal data.

## Troubleshooting Data Mismatches

1. Inspect the latest `pipeline_runs` row (or the GitHub Actions Job Summary) for run status, extracted/loaded/rejected counts, and reject rate.
2. Compare accepted and rejected counts against the authorized HubSpot test dataset.
3. Verify `contacts`, `contact_rejects`, and `rpt_*` outputs in BigQuery for the target `snapshot_date`.
4. Compare the Google Sheets tabs with the BigQuery report output, then check Looker Studio data-source field refresh, date filters, and chart metrics.

## Known Limitations

- Google BigQuery Sandbox enforces a 10 GiB lifetime storage quota and expires tables/partitions after 60 days; it is not suitable for durable production retention.
- The full HubSpot contact list is collected in memory during extraction (appropriate for small datasets, not multi-million-row syncs).
- `npm run setup:bq` creates missing tables only; existing BigQuery base table schemas are not automatically migrated.
- HubSpot and Google Cloud credentials are external prerequisites.
