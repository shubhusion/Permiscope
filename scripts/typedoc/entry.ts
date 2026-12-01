/**
 * TypeDoc entry point.
 *
 * TypeDoc 0.28 walks its entry points with minimatch. This repository overrides
 * minimatch to v11 for the GHSA-g3hv-75wg-m249 fix, but TypeDoc still calls the
 * v10-only `matchOne` method while expanding a glob or directory. A single flat
 * entry file avoids that walk: TypeDoc resolves the real API through the import
 * below, and this directory contains no subdirectories to recurse into.
 *
 * Keep this file alone in scripts/typedoc until TypeDoc supports minimatch v11.
 */
export * from '../../src/index';
