# Project report and agent handoff

**Last checked:** 2026-12-13
**Repository:** `Desmond-Ed/marketing-data-pipeline`
**Implementation baseline:** UI/UX & reporting-layer polish (BI-ready SQL labels/freshness columns, Sheets KPI fields, CLI & GitHub Actions Step Summary, Mermaid README)
**Purpose:** Give a new coding agent a ground-up, evidence-based understanding of the project and its actual state.

## 1. What this project is

This is a small Node.js ETL pipeline that extracts HubSpot contact records, validates and transforms them, loads them to Google BigQuery, and builds reporting tables with BigQuery SQL. The intended downstream consumer is a Looker Studio marketing and pipeline-health dashboard. The supplied build guide also describes scheduled GitHub Actions runs.

The project is designed around fake/test contact data. It minimizes stored personal information by not loading raw email addresses, uses BigQuery load jobs rather than streaming inserts, and replaces a daily partition so reruns are generally repeatable.

The implemented local data flow is:

```text
HubSpot Contacts API
  -> paginated extraction with retry handling
  -> validation, normalization, email hashing, and reject collection
  -> BigQuery contacts and contact_rejects daily partitions
  -> CREATE OR REPLACE BigQuery reporting models
  -> pipeline_runs execution record and structured terminal logs
```

## 2. Current state: implemented versus planned

### Verified implemented

- Local configuration through dotenv and required HubSpot token / Google Cloud project settings.
- HubSpot contacts extraction with pagination and retry handling for HTTP 429 and 5xx responses.
- Contact transformation, source normalization, validation, deduplication, and reject reasons.
- BigQuery schemas and table initialization for `contacts`, `contact_rejects`, and `pipeline_runs`.
- NDJSON BigQuery load jobs and SQL model execution.
- Two BigQuery SQL report models.
- Optional Google Sheets publishing for aggregate leads-by-day, funnel, and pipeline-run reports. Sheet tabs are replaced in one batch update; missing tabs and API errors fail visibly.
- `DRY_RUN=1` extracts and transforms, applies the quality gates, logs completion, and skips BigQuery client creation and all BigQuery calls, including the `pipeline_runs` insert. An automated test verifies the dry-run path does not create a BigQuery client or call the loader/model code.
- Empty-extract and 20% maximum reject-rate quality gates.
- CI and pipeline GitHub Actions workflow definitions. The pipeline workflow runs manually or daily at `15 5 * * *` UTC.
- The GitHub pipeline workflow exposes the optional `REPORT_SHEET_ID` repository variable to the application.
- Vitest unit tests for contact transformation, HubSpot retry behavior, pagination, and dry-run isolation (all tests use mock responses; no live API calls).
- An earlier authenticated end-to-end run was observed on 2026-11-25: **302 records extracted, 15 rejected, and both SQL models built**. Before the metric correction, that run reported `rows_loaded: 302` (287 accepted contacts plus 15 rejects). The current metric counts accepted contacts only.
- `npm run setup:bq` succeeded and reported that all three base tables already existed.
- Two subsequent authenticated pipeline runs both succeeded with **302 extracted, 287 accepted contacts loaded, 15 rejected, and both SQL models built**. BigQuery confirmed the contacts partition remained at 287 rows after the second run, and both successful records were present in `pipeline_runs`.
- On 2026-11-25, workflow run [45678974894](https://github.com/Desmond-Ed/marketing-data-pipeline/actions/runs/45678974894) succeeded after the Sheets publisher was deployed. It loaded **287 accepted contacts**, recorded **15 rejects**, and logged `reports_published` for **208 Leads by day rows, 50 Funnel rows, and 8 Pipeline runs rows**.
- Daily scheduled GitHub Actions runs (`05:15 UTC`) have since executed and succeeded consecutively (e.g., run `49156325591` on 2026-12-13: 302 extracted, 287 loaded, 15 rejected, 208 Leads by day rows, 50 Funnel rows, 25 Pipeline runs rows).
- A public Looker Studio dashboard is live at `https://datastudio.google.com/reporting/f517ada2-4800-4078-92be-2926c07fe757` (synthetic/test data) and linked from `README.md`.
- SQL reporting models (`01_rpt_leads_by_source_daily.sql`, `02_rpt_funnel.sql`) and `src/reports/sheets.js` now append BI-ready display labels (`lead_source_label`, `lifecycle_stage_label`), data freshness watermarks (`snapshot_date`, `refreshed_at`), and pipeline-health KPI helpers (`reject_rate`, `duration_sec`, `is_success`) while preserving existing column order for backward compatibility.
- `src/summary.js` adds a human-readable CLI run summary (written to `stderr` so `stdout` remains pure NDJSON) and automatic GitHub Actions Job Summary (`$GITHUB_STEP_SUMMARY`) Markdown output.
- A controlled run with a temporary invalid token exited non-zero and wrote a `failed` record to `pipeline_runs`; `.env` was not changed. BigQuery confirmed the daily reject breakdown was 15 `missing_email`.
- The zero-row partition replacement, Google Sheets publisher, and run summaries have unit coverage. Latest local test run: **5 test files, 19 tests**.

### Not present or not yet verified

- Looker Studio report edits (switching Funnel bar chart from `Record Count` to `SUM(contacts)`, displaying the new `lifecycle_stage_label` and freshness fields, adding KPI scorecards/filters, and enabling `Fit to width` for mobile) require the owner's Google account in Looker Studio Edit mode.
- The GitHub workflow publishes to the configured report sheet when `REPORT_SHEET_ID` is set.
- `HUBSPOT_TOKEN`, `GCP_SA_KEY`, and `GCP_PROJECT_ID` are configured in GitHub Actions. The repository variable and secret names are not secret values and may be referenced in workflow configuration.
- Workflow actions use the current major tags checked for this change: `actions/checkout@v7`, `actions/setup-node@v7`, and `google-github-actions/auth@v3`.
- The guide's dashboard, fresh-clone, and final application checkpoints are future work unless independently verified.
- The build guide is user-provided context and is not checked into the repository.

Never report any of these planned items as shipped without checking the repository and, where applicable, the external service.

## 3. Repository map

| Path | Responsibility |
|---|---|
| `src/run.js` | Pipeline orchestrator: config, table setup, extract, transform, daily loads, models, run logging, terminal summary. |
| `src/config.js` | Loads dotenv and provides required/optional HubSpot and BigQuery configuration. |
| `src/logger.js` | Emits structured JSON log lines to stdout. |
| `src/hubspot/client.js` | Shared HubSpot HTTP client, bearer-token authentication, retries/backoff, and API error formatting. |
| `src/hubspot/extract.js` | Requests contact properties in pages of 100 and follows HubSpot's `after` cursor. |
| `src/transform/contacts.js` | Validates email, rejects missing/invalid/duplicate email rows, normalizes sources, and creates minimized contact rows. |
| `src/bigquery/schemas.js` | BigQuery schemas for contacts, rejects, and run metadata. |
| `src/bigquery/load.js` | Writes temporary NDJSON and starts BigQuery load jobs, with append or replace disposition. |
| `src/bigquery/model.js` | Reads sorted `.sql` files, renders project/dataset placeholders, and submits each query to BigQuery. |
| `scripts/setup-bigquery.js` | Creates the dataset if necessary and ensures the three base tables exist. It does not update schemas of existing tables. |
| `scripts/seed-hubspot.js` | Creates HubSpot custom properties and synthetic contacts. This is a mutating script. |
| `scripts/probe.js` | Sends experimental property-creation POST requests to HubSpot. This is mutating despite its name. |
| `.github/workflows/ci.yml` | Runs `npm ci` and `npm test` on pushes to `main` and pull requests. |
| `.github/workflows/pipeline.yml` | Manual pipeline workflow with concurrency and a 15-minute timeout. Cron is intentionally commented out until credentials are configured and a successful manual run is confirmed. |
| `sql/01_rpt_leads_by_source_daily.sql` | Creates/replaces daily lead counts by signup date and normalized source. |
| `sql/02_rpt_funnel.sql` | Creates/replaces contact counts by lifecycle stage and lead source. |
| `tests/contacts.test.js` | Unit tests for source normalization and contact transformation. |
| `tests/hubspot.test.js` | Mocked tests for retry handling and paginated extraction. |
| `tests/pipeline.test.js` | Verifies dry-run mode does not initialize BigQuery or call its write/model paths. |
| `package.json` / `package-lock.json` | Scripts, runtime requirement, and dependency lock. |
| `.env.example` | Safe template for local settings. Never put real keys or machine-specific credential paths here. |
| `.gitignore` | Ignores `node_modules/`, `.env`, common key files, and `tmp/`. |

## 4. Runtime, dependencies, and commands

- JavaScript ES modules (`"type": "module"`).
- Node.js `>=20` (the package declares this in `package.json`).
- Runtime dependencies: `@google-cloud/bigquery`, `dotenv`.
- Google Sheets API client dependency: `googleapis`.
- Test dependency: `vitest`.
- There is no configured build, lint, or type-check command.

Run commands from the repository root:

```powershell
npm ci
npm test
npm run setup:bq
npm run pipeline
```

Defined package scripts:

| Command | Effect |
|---|---|
| `npm test` | Runs `vitest run`. |
| `npm run setup:bq` | Ensures the BigQuery dataset and three base tables exist. |
| `npm run pipeline` | Runs `node src/run.js`; this contacts HubSpot and BigQuery and writes data. |
| `npm run seed` | Runs `scripts/seed-hubspot.js`; this creates synthetic HubSpot properties and contacts. |
| `DRY_RUN=1 npm run pipeline` (PowerShell: `$env:DRY_RUN='1'; npm run pipeline`) | Reads HubSpot contacts, transforms and checks them, but makes no BigQuery calls or writes. It still needs a valid HubSpot token and makes live HubSpot read requests. |

The dry run is read-only with respect to BigQuery, not HubSpot: it still fetches live contact records. Do not run it against an account unless the read operation is authorized.

## 5. Configuration and credentials

`src/config.js` loads dotenv. Required settings:

- `HUBSPOT_TOKEN`
- `GCP_PROJECT_ID`

Optional settings and defaults:

- `HUBSPOT_BASE_URL` → `https://api.hubapi.com`
- `HUBSPOT_CONTACTS_PATH` → `/crm/v3/objects/contacts`
- `BQ_DATASET` → `marketing`
- `BQ_LOCATION` → `US`
- `REPORT_SHEET_ID` → unset by default; when set, enables publishing of three aggregate report tabs.
- `GOOGLE_APPLICATION_CREDENTIALS` is consumed by Google authentication libraries; it must point to a valid credential JSON file if using a service-account key.

Local setup:

1. Copy `.env.example` to `.env`.
2. Set the HubSpot private-app token and BigQuery project ID locally.
3. Configure Google Application Default Credentials, or set `GOOGLE_APPLICATION_CREDENTIALS` to a valid service-account JSON file.
4. Ensure the BigQuery identity has permissions to create/load/query the required dataset and tables.
5. Keep `.env` and service-account keys outside version control. Never paste their contents into agent context, logs, or documentation.

An earlier run failed because the credential environment variable pointed to a directory, then to a non-credential file. It was subsequently corrected locally and `npm run setup:bq` succeeded. The actual local `.env` is ignored and deliberately not recorded in this report.

The GitHub pipeline workflow expects repository secret `HUBSPOT_TOKEN`, repository secret `GCP_SA_KEY` (complete service-account JSON), and repository variable `GCP_PROJECT_ID`. `REPORT_SHEET_ID` is an optional repository variable. Configure these directly in GitHub Settings; never add secret values to the repository or chat. `google-github-actions/auth@v3` supplies Google credentials to BigQuery and the Sheets API.

## 6. Pipeline behavior, step by step

1. `src/run.js` loads dotenv, obtains config, and captures a UTC timestamp/date and UUID run ID.
2. In a normal run, it creates the BigQuery client and dataset if needed, then ensures `contacts`, `contact_rejects`, and `pipeline_runs` exist. `contacts` and `contact_rejects` are day-partitioned on `snapshot_date` when newly created. A dry run skips client creation and all these BigQuery calls.
3. `extractContacts()` requests 100 contacts per page with email, lifecycle stage, creation/modification timestamps, and custom marketing properties. It follows the API paging cursor.
4. `hubspotFetch()` adds the bearer token and JSON content type. It retries 429 and 5xx responses up to five retries, preferring `Retry-After`, otherwise using capped exponential delay plus jitter. Other HTTP failures throw an error with a bounded response body.
5. `transformContacts()`:
   - Lowercases and validates email.
   - Rejects missing email, invalid email, and duplicate email (duplicate comparison is case-insensitive due to normalization).
   - Hashes accepted email with SHA-256 and stores its domain, not the raw address.
   - Normalizes known source aliases (for example `Google Ads` → `google`, `FB` → `facebook`); blank values become `unknown`, unrecognized values become `other`.
   - Uses explicit `signup_date` or falls back to HubSpot `createdate`.
6. The orchestrator fails the run if extraction returns zero contacts or if the reject rate is above 20%.
7. With `DRY_RUN=1`, it logs `dry_run_complete` and `run_finished`, then exits without initializing BigQuery, writing any table, running models, or inserting into `pipeline_runs`.
8. Otherwise, accepted contacts and rejects are loaded to date-decorated BigQuery partitions with `WRITE_TRUNCATE`; this replaces that partition on successful non-empty loads. Run metadata is appended to `pipeline_runs`.
9. `runModels()` reads `.sql` files alphabetically, substitutes `{{project}}` and `{{dataset}}`, and executes them in BigQuery.
10. The program logs JSON status/count information and throws after recording a pipeline failure.

### Current metric semantics

`rows_extracted` is source records fetched. `rows_rejected` is transformed rejects. `rows_loaded` counts accepted contact rows loaded to `contacts`; rejected rows are counted separately and are not included. A unit test verifies this distinction.

## 7. BigQuery data model

### `contacts`

Day-partitioned by `snapshot_date` on creation. Fields:

- `snapshot_date` (required DATE)
- `contact_id` (required STRING)
- `email_hash` (STRING; SHA-256 of normalized email)
- `email_domain` (STRING)
- `lifecycle_stage` (STRING)
- `lead_source` (STRING)
- `lead_campaign` (STRING)
- `signup_date` (DATE)
- `created_at` (TIMESTAMP)
- `extracted_at` (required TIMESTAMP)

No raw email is included. Hashing is pseudonymization, not guaranteed anonymization; email hashes may be guessable if an attacker can test candidate addresses.

### `contact_rejects`

Day-partitioned by `snapshot_date` on creation. Contains `snapshot_date`, HubSpot `contact_id`, `reason`, and `extracted_at`. Current reject reasons are `missing_email`, `invalid_email`, and `duplicate_email`.

### `pipeline_runs`

Append-only run records with `run_id`, start/finish timestamps, snapshot date, status, extracted/loaded/rejected counts, duration, and error string.

### Reporting tables

- `rpt_leads_by_source_daily`: counts contacts by `signup_date` and `lead_source`, using the latest available `snapshot_date`; rows with no signup date are excluded.
- `rpt_funnel`: counts contacts by lifecycle stage and lead source, using the latest available snapshot; it assigns a display order to known lifecycle stages.

The SQL uses BigQuery backticks and GoogleSQL syntax. It is not SQL Server SQL. Raw template SQL contains placeholders; `src/bigquery/model.js` renders them at runtime.

## 8. Important operational limitations and risks

1. **Dry run still reads HubSpot.** It avoids all BigQuery calls/writes, but makes live HubSpot API requests and can fail its quality gates.
2. **Zero-row loads use partition deletion.** `loadNdjson()` returns immediately for empty arrays; the runner explicitly deletes that day from the corresponding table to avoid stale same-day rows.
3. **Run logging has a boundary.** Dataset/table setup failures may happen before `pipeline_runs` can be written. A failure while writing the run record is surfaced as `run_log_failed`.
4. **Existing schemas are not migrated.** The setup script only creates missing tables; schema changes require a deliberate migration or table recreation plan.
5. **Full extraction each run.** The runner collects all HubSpot pages into memory before transformation; suitable for the current small demo, not necessarily large data volumes.
6. **Same-day reruns overwrite.** The contacts/rejects tables use daily partition replacement to avoid normal duplicate accumulation. Verify zero-row behavior before asserting strict idempotency for all cases.
7. **Raw IDs and domains remain.** Email addresses are removed, but HubSpot contact IDs and email domains are still potentially sensitive or identifying.
8. **Mutating helper scripts.** `npm run seed` adds properties and contacts. `scripts/probe.js` sends property-creation POST requests. Only use them with an explicitly approved test account.
9. **External prerequisites.** Real execution requires valid HubSpot credentials/scopes, valid Google credentials, and BigQuery permissions/billing or sandbox access. Do not substitute SQL Server for BigQuery to work around SQL dialect errors.
10. **Optional dashboard publisher.** If `REPORT_SHEET_ID` is configured, the pipeline writes only aggregate lead, funnel, and run metadata fields to the three required tabs. Sheets publishing errors fail the workflow, but are reported after the BigQuery run record is written.
11. **Sandbox retention.** BigQuery Sandbox has a 10 GiB lifetime storage quota; tables, views, and partitions expire after 60 days. Confirm current Google limits before relying on Sandbox for a portfolio demo.
12. **Deployment limitations.** CI, a manual BigQuery + Sheets pipeline run, and the three Looker Studio reports are verified. The daily schedule is enabled, but a successful automatically scheduled run has not yet been verified. No public dashboard URL is recorded.

## 9. Suggested next steps from the supplied build guide

Treat this as a roadmap, not a statement of current functionality:

1. GitHub Actions CI and the manual pipeline workflow are verified.
2. `HUBSPOT_TOKEN`, `GCP_SA_KEY`, and `GCP_PROJECT_ID` are configured in GitHub settings.
3. Two manual pipeline runs succeeded and confirmed BigQuery run metadata. The daily schedule (`15 5 * * *` UTC) is now enabled.
4. Empty partition replacement and optional aggregate Sheets publishing are implemented and covered by unit tests.
5. The report spreadsheet, tabs, service-account sharing, `REPORT_SHEET_ID`, and manual publish are verified.
6. The owner confirmed all three Looker Studio reports display correctly; document a public URL only if intentionally published and safe.
7. Verify a successful scheduled run. README includes architecture, setup, privacy, and known free-tier retention limits.
8. Run fresh-clone verification and scan current files and Git history for exposed credentials before wider sharing.

The supplied guide has example snippets that differ from the checked-in implementation. Its module example imports `bigquery/models.js`, while the actual module is `src/bigquery/model.js`. Prefer the code in this repository, then update the guide/report intentionally.

## 10. Agent working conventions

- Inspect the relevant source and current Git status before editing; preserve unrelated user changes.
- Keep edits surgical and use existing patterns (ES modules, Vitest, BigQuery SDK, structured JSON logs).
- For changes to transform/API/pipeline behavior, add or update focused tests; validate with `npm test`.
- Never run a live write operation (HubSpot seed/probe, pipeline, or BigQuery setup) without authorization and valid intended credentials.
- Keep secrets out of documentation and responses. Do not inspect or reveal the local `.env` or service-account JSON.
- Update this handoff when a meaningful behavior or milestone changes. Clearly distinguish verified implementation, externally observed behavior, and plans.
