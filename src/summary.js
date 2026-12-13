import { appendFile } from 'node:fs/promises';

function formatRejectRate(run) {
  if (!run.rows_extracted) return '0.0%';
  return `${((run.rows_rejected / run.rows_extracted) * 100).toFixed(1)}%`;
}

function formatDuration(durationMs) {
  if (!Number.isFinite(durationMs)) return '0.00s';
  return `${(durationMs / 1000).toFixed(2)}s`;
}

export function formatRunSummary(run, { dryRun = false, reportCounts = null } = {}) {
  const mode = dryRun ? 'DRY RUN (HubSpot read-only)' : 'LIVE';
  const statusLabel = run.status === 'success' ? 'SUCCESS' : 'FAILED';
  const lines = [
    '',
    '==================================================',
    '  Marketing Data Pipeline - Run Summary',
    '==================================================',
    `  Status        : ${statusLabel}`,
    `  Mode          : ${mode}`,
    `  Snapshot Date : ${run.snapshot_date}`,
    `  Run ID        : ${run.run_id}`,
    `  Duration      : ${formatDuration(run.duration_ms)}`,
    '--------------------------------------------------',
    `  Extracted     : ${run.rows_extracted}`,
    `  Loaded        : ${dryRun ? '0 (skipped in dry run)' : run.rows_loaded}`,
    `  Rejected      : ${run.rows_rejected} (${formatRejectRate(run)}; limit <= 20.0%)`,
  ];

  if (reportCounts && Object.keys(reportCounts).length > 0) {
    lines.push('--------------------------------------------------');
    lines.push('  Published Google Sheets Tabs:');
    for (const [tab, count] of Object.entries(reportCounts)) {
      lines.push(`    - ${tab.padEnd(16)} ${count} rows`);
    }
  }

  if (run.error) {
    lines.push('--------------------------------------------------');
    lines.push(`  Error         : ${run.error}`);
  }

  lines.push('==================================================');
  lines.push('');
  return lines.join('\n');
}

export function formatStepSummaryMarkdown(run, { dryRun = false, reportCounts = null } = {}) {
  const statusBadge = run.status === 'success' ? 'PASS' : 'FAIL';
  const lines = [
    `## Marketing Data Pipeline — ${statusBadge}`,
    '',
    '| Metric | Value |',
    '| :--- | :--- |',
    `| **Status** | \`${run.status}\` |`,
    `| **Mode** | ${dryRun ? 'Dry run (no BigQuery writes)' : 'Live'} |`,
    `| **Snapshot date** | \`${run.snapshot_date}\` |`,
    `| **Run ID** | \`${run.run_id}\` |`,
    `| **Extracted** | ${run.rows_extracted} |`,
    `| **Loaded (accepted)** | ${dryRun ? '0 (dry run)' : run.rows_loaded} |`,
    `| **Rejected** | ${run.rows_rejected} (${formatRejectRate(run)} / 20.0% gate) |`,
    `| **Duration** | ${formatDuration(run.duration_ms)} |`,
  ];

  if (reportCounts && Object.keys(reportCounts).length > 0) {
    lines.push('', '### Published Google Sheets Report Tabs', '', '| Tab | Rows |', '| :--- | ---: |');
    for (const [tab, count] of Object.entries(reportCounts)) {
      lines.push(`| ${tab} | ${count} |`);
    }
  }

  if (run.error) {
    lines.push('', `> **Error:** ${run.error}`);
  }

  lines.push('');
  return lines.join('\n');
}

export async function writeStepSummary(markdown, summaryPath = process.env.GITHUB_STEP_SUMMARY) {
  if (!summaryPath) return false;
  await appendFile(summaryPath, markdown, 'utf8');
  return true;
}
