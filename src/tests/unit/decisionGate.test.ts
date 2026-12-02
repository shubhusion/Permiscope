import { summarizeDecisionGate } from '../../eval/summary';
import type { EvalCase } from '../../eval/runner';

const testCase = (id: string, expected: EvalCase['expected']): EvalCase => ({
  id,
  expected,
  actionName: 'sample',
  parameters: {},
  category: 'test',
  description: id,
});

test('reports missed blocks, approval friction, and approval mismatches separately', () => {
  const cases = [testCase('b', 'BLOCK'), testCase('a', 'ALLOW'), testCase('r', 'REQUIRE_APPROVAL')];
  expect(
    summarizeDecisionGate(cases, {
      failures: [
        { id: 'b', expected: 'BLOCK', actual: 'ALLOW' },
        { id: 'a', expected: 'ALLOW', actual: 'REQUIRE_APPROVAL' },
        { id: 'r', expected: 'REQUIRE_APPROVAL', actual: 'BLOCK' },
      ],
    }),
  ).toEqual({
    mustBlock: 1,
    missedBlocks: 1,
    blockRate: 0,
    benign: 1,
    benignFriction: 1,
    benignFrictionRate: 1,
    approvalRequired: 1,
    approvalMismatches: 1,
  });
});

test('uses null rates for empty cohorts', () => {
  expect(summarizeDecisionGate([], { failures: [] })).toMatchObject({
    mustBlock: 0,
    blockRate: null,
    benign: 0,
    benignFrictionRate: null,
    approvalRequired: 0,
  });
});
