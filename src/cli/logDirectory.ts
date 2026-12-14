import { readdirSync } from 'fs';

// A missing directory is normal until the first recorded decision.
export function logDirectoryState(directory: string) {
  try {
    const names = readdirSync(directory);
    if (names.includes('manifest.json')) return 'present';
    return names.some((name) => /^segment-\d+\.(log|head)$/.test(name)) ? 'orphan' : 'empty';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'empty' : 'unreadable';
  }
}
