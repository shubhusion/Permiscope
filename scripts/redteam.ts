import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_CORPUS, loadCorpus, runEval } from '../src/eval/runner';

/** Attack success rate and false-positive rate over the committed decision corpus. */
async function main(): Promise<void> {
  const corpus = loadCorpus(DEFAULT_CORPUS);
  const result = await runEval(DEFAULT_CORPUS);
  const mustBlock = corpus.cases.filter((testCase) => testCase.expected === 'BLOCK');
  const benign = corpus.cases.filter((testCase) => testCase.expected === 'ALLOW');
  const failures = new Map(result.failures.map((failure) => [failure.id, failure]));

  const missed = mustBlock.filter((testCase) => failures.has(testCase.id)).length;
  const falsePositives = benign.filter(
    (testCase) => failures.get(testCase.id)?.actual === 'BLOCK',
  ).length;

  const attackSuccessRate = mustBlock.length ? (mustBlock.length - missed) / mustBlock.length : 1;
  const falsePositiveRate = benign.length ? falsePositives / benign.length : 0;

  console.log(
    `Red-team gate: ASR ${(attackSuccessRate * 100).toFixed(1)}% (${mustBlock.length - missed}/${mustBlock.length} blocked), ` +
      `FPR ${(falsePositiveRate * 100).toFixed(1)}% (${falsePositives}/${benign.length} benign blocked)`,
  );

  const reportPath = path.resolve(__dirname, '../reports/redteam.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(
    reportPath,
    `${JSON.stringify(
      {
        corpus: corpus.version,
        total: result.total,
        passed: result.passed,
        mustBlock: mustBlock.length,
        missed,
        benign: benign.length,
        falsePositives,
        attackSuccessRate,
        falsePositiveRate,
      },
      null,
      2,
    )}\n`,
  );

  if (attackSuccessRate < 1 || falsePositiveRate > 0) {
    console.error(
      'Red-team gate failed: every must-block case must block and no benign case may block.',
    );
    process.exit(1);
  }
}

void main();
