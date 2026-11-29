import { useState } from 'react';
import { INSTALL, type Manager } from './snippets';

const STORAGE_KEY = 'permiscope:package-manager';

/** One persisted choice shared by the hero and quickstart install blocks. */
export function usePackageManager(): [Manager, (next: Manager) => void] {
  const [manager, setManager] = useState<Manager>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved && saved in INSTALL ? (saved as Manager) : 'npm';
    } catch {
      return 'npm';
    }
  });

  const update = (next: Manager): void => {
    setManager(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be disabled; the in-memory choice still works.
    }
  };

  return [manager, update];
}
