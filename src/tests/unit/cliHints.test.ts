import { REPORT_URL, reportHint } from '../../cli/hints';

describe('human-facing CLI report hints', () => {
  test('uses a fixed generic URL with no input parameters', () => {
    expect(REPORT_URL).toContain('template=bug_report.md');
    expect(REPORT_URL).toContain('title=CLI%20issue');
    expect(REPORT_URL).not.toMatch(/command|path|token|policy/i);
  });

  test('points users to the redacted diagnostics command', () => {
    const hint = reportHint();
    expect(hint).toContain('permiscope doctor --report');
    expect(hint).toContain(REPORT_URL);
    expect(hint).not.toMatch(/rm -rf|\/etc\/passwd|SUPER_SECRET/i);
  });
});
