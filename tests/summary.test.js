import { describe, it, expect } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  formatRunSummary,
  formatStepSummaryMarkdown,
  writeStepSummary,
} from '../src/summary.js';

const sampleRun = {
  run_id: '5a64a12c-bd71-4aa2-aafb-09bd7a6fe16b',
  snapshot_date: '2026-12-13',
  status: 'success',
  rows_extracted: 302,
  rows_loaded: 287,
  rows_rejected: 15,
  duration_ms: 10477,
  error: null,
};

describe('summary formatting', () => {
  it('formats a readable terminal summary with published sheet counts', () => {
    const text = formatRunSummary(sampleRun, {
      dryRun: false,
      reportCounts: { 'Leads by day': 208, Funnel: 50, 'Pipeline runs': 25 },
    });
    expect(text).toContain('Status        : SUCCESS');
    expect(text).toContain('Rejected      : 15 (5.0%; limit <= 20.0%)');
    expect(text).toContain('Duration      : 10.48s');
    expect(text).toContain('Leads by day');
    expect(text).toContain('208 rows');
  });

  it('formats dry-run and failure states clearly', () => {
    const dryText = formatRunSummary(
      { ...sampleRun, rows_loaded: 0 },
      { dryRun: true },
    );
    expect(dryText).toContain('DRY RUN');
    expect(dryText).toContain('0 (skipped in dry run)');

    const failMd = formatStepSummaryMarkdown(
      { ...sampleRun, status: 'failed', error: 'Quality gate: extracted 0 records' },
      { dryRun: false },
    );
    expect(failMd).toContain('FAIL');
    expect(failMd).toContain('Quality gate: extracted 0 records');
  });

  it('writes Markdown step summary when a target path is provided', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'mdp-summary-'));
    const target = path.join(dir, 'summary.md');
    try {
      const md = formatStepSummaryMarkdown(sampleRun, {
        reportCounts: { 'Leads by day': 208 },
      });
      expect(await writeStepSummary(md, '')).toBe(false);
      expect(await writeStepSummary(md, target)).toBe(true);
      const written = await readFile(target, 'utf8');
      expect(written).toContain('Marketing Data Pipeline — PASS');
      expect(written).toContain('| Leads by day | 208 |');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
