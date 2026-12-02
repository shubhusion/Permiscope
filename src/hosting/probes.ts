import { constants, promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import type { Express } from 'express';

const READY_TIMEOUT_MS = 500;

async function checkStorage(path: string, kind: 'file' | 'directory'): Promise<void> {
  const stat = await fs.stat(path);
  if (kind === 'file' ? !stat.isFile() : !stat.isDirectory()) {
    throw new Error('Unexpected storage type');
  }
  await fs.access(
    path,
    constants.R_OK | constants.W_OK | (kind === 'directory' ? constants.X_OK : 0),
  );
}

export async function checkWritableStore(file: string): Promise<void> {
  await checkStorage(dirname(file), 'directory');
  await checkStorage(file, 'file');
}

export function registerProbes(app: Express, checkReadiness: () => Promise<void>) {
  let inFlight: Promise<boolean> | undefined;

  function check(): Promise<boolean> {
    if (inFlight) return inFlight;

    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), READY_TIMEOUT_MS);
    });
    const result = Promise.resolve()
      .then(checkReadiness)
      .then(
        () => true,
        () => false,
      )
      .finally(() => {
        clearTimeout(timer);
        inFlight = undefined;
      });
    // Keep sharing the timed-out result until the underlying I/O finishes.
    inFlight = Promise.race([result, deadline]);
    return inFlight;
  }

  app.get('/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });
  app.get('/ready', async (_req, res) => {
    const ready = await check();
    res
      .set('Cache-Control', 'no-store')
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ready' : 'not_ready' });
  });
}
