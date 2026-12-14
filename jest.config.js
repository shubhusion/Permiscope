/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  verbose: true,
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  setupFiles: ['<rootDir>/src/tests/console-setup.ts'],
  // The OpenCode plugin imports the public package name; map it to the local
  // source so unit tests exercise the same API without a published install.
  moduleNameMapper: {
    '^permiscope$': '<rootDir>/src/index.ts',
  },
  // Keep workers bounded: several suites share temp directories and lockfiles,
  // and unconstrained workers make CI flaky on small runners.
  maxWorkers: 2,
  collectCoverage: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/tests/**',
    '!src/dashboard/**',
    // CLI entry (index.ts) is exercised via smoke/e2e tests, not unit tests;
    // report/setup are unit-tested and stay in the coverage gate (#343).
    '!src/index.ts',
    '!src/cli/index.ts',
  ],
  coverageReporters: ['text-summary'],
  coverageThreshold: {
    global: {
      statements: 70,
      branches: 65,
      functions: 72,
      lines: 72,
    },
  },
};
