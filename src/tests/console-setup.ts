/**
 * Silence only the expected fail-closed logging messages emitted by regression
 * tests that deliberately delete temp dirs or omit credentials. Applied before
 * test modules load so import-time loggers are covered too.
 */
// Hook adapters write decision records by default. Unit tests inject recorders
// explicitly; the global opt-out keeps ordinary tests from creating logs.
process.env.PERMISCOPE_HOOK_LOG = 'off';

const expectedMessages = [
  'PERMISCOPE_AUDIT_SECRET not set',
  'Failed to write audit log:',
  'PERMISCOPE_DASHBOARD_TOKEN not set',
];

const isExpected = (value: unknown): boolean =>
  typeof value === 'string' && expectedMessages.some((message) => value.includes(message));

const warn = console.warn.bind(console);
const error = console.error.bind(console);

console.warn = (...args: unknown[]): void => {
  if (!isExpected(args[0])) warn(...args);
};
console.error = (...args: unknown[]): void => {
  if (!isExpected(args[0])) error(...args);
};
