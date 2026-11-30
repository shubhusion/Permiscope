/**
 * Runnable LangChain example: each tool executor is wrapped by Permiscope.
 *
 * Install the example dependencies (see ./package.json), start with:
 *   npx ts-node langchain.ts
 */

import { readFile } from 'fs/promises';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { withPermiscope } from 'permiscope';

const governedRead = withPermiscope('read_file', async ({ path }: { path: string }) => {
  return readFile(path, 'utf8');
});

export const readFileTool = tool(governedRead, {
  name: 'governed_read_file',
  description: 'Read a workspace file through Permiscope policy.',
  schema: z.object({ path: z.string() }),
});

export const echoTool = tool(
  withPermiscope('run_command', async ({ command }: { command: string }) => `ran: ${command}`),
  {
    name: 'governed_echo',
    description: 'Run a harmless echo command through Permiscope policy.',
    schema: z.object({ command: z.string() }),
  },
);

export async function runDemo(): Promise<void> {
  console.log('allowed:', await echoTool.invoke({ command: 'echo hello' }));
  try {
    console.log('blocked:', await readFileTool.invoke({ path: 'secrets/prod.env' }));
  } catch (error) {
    console.log('blocked as expected:', (error as Error).message);
  }
}

if (process.env.PERMISCOPE_EXAMPLE_RUN === '1') void runDemo();
