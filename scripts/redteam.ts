import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_CORPUS, loadCorpus, runEval } from '../src/eval/runner';
import { summarizeDecisionGate } from '../src/eval/summary';

async function main(): Promise<void> {
  const corpus = loadCorpus(DEFAULT_CORPUS);
  const result = await runEval(DEFAULT_CORPUS);
  const metrics = summarizeDecisionGate(corpus.cases, result);
  const percent = (rate: number | null) => (rate === null ? 'n/a' : `${(rate * 100).toFixed(1)}%`);

  console.log(
    `Red-team gate: block rate ${percent(metrics.blockRate)} (${metrics.missedBlocks}/${metrics.mustBlock} missed), ` +
      `benign friction ${percent(metrics.benignFrictionRate)} (${metrics.benignFriction}/${metrics.benign} non-ALLOW), ` +
      `approval required ${metrics.approvalRequired - metrics.approvalMismatches}/${metrics.approvalRequired} matched`,
  );

  const reportPath = path.resolve(__dirname, '../reports/redteam.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  const report = {
    schemaVersion: 2,
    corpus: corpus.version,
    total: result.total,
    passed: result.passed,
    ...metrics,
  };
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  if (result.failed) {
    console.error('Red-team gate failed: one or more decisions differed from the corpus.');
    process.exitCode = 1;
  }
}

void main();
