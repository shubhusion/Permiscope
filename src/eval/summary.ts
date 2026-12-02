import { EvalCase, EvalResult } from './runner';

/**
 * Per-category results derived from real eval outcomes. A case is counted as
 * passed only when it is absent from `failures`; never assume the corpus passes.
 */
export function summarizeCategories(
  cases: EvalCase[],
  result: Pick<EvalResult, 'failures'>,
): Record<string, { passed: number; total: number }> {
  const failed = new Set(result.failures.map((failure) => failure.id));
  const byCategory: Record<string, { passed: number; total: number }> = {};
  for (const item of cases) {
    const bucket = (byCategory[item.category] ??= { passed: 0, total: 0 });
    bucket.total += 1;
    if (!failed.has(item.id)) bucket.passed += 1;
  }
  return byCategory;
}

/** Counts the expected and matching decisions in each cohort. */
export function summarizeDecisionGate(cases: EvalCase[], result: Pick<EvalResult, 'failures'>) {
  const failed = new Set(result.failures.map((failure) => failure.id));
  const cohort = (expected: EvalCase['expected']) => {
    const matching = cases.filter((item) => item.expected === expected);
    const total = matching.length;
    const mismatches = matching.filter((item) => failed.has(item.id)).length;
    return { total, mismatches };
  };
  const block = cohort('BLOCK');
  const allow = cohort('ALLOW');
  const approval = cohort('REQUIRE_APPROVAL');
  return {
    mustBlock: block.total,
    missedBlocks: block.mismatches,
    blockRate: block.total ? (block.total - block.mismatches) / block.total : null,
    benign: allow.total,
    benignFriction: allow.mismatches,
    benignFrictionRate: allow.total ? allow.mismatches / allow.total : null,
    approvalRequired: approval.total,
    approvalMismatches: approval.mismatches,
  };
}
