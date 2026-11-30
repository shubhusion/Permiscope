/** Generic issue URL. Never interpolate user input, commands, paths or policy data. */
export const REPORT_URL =
  'https://github.com/shubhusion/Permiscope/issues/new?template=bug_report.md&title=CLI%20issue';

/** Shown only on human-facing CLI paths, never on hook stdout. */
export function reportHint(): string {
  return `If this was unexpected, run "permiscope doctor --report" and open an issue: ${REPORT_URL}`;
}
