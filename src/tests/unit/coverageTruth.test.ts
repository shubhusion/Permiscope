import * as fs from 'fs';
import * as path from 'path';
import { HOST_CONFIGS } from '../../cli/setup';
import { mapHookAction } from '../../hooks/claude';
import { AGENT_PROMPTS } from '../../../web/src/snippets';

const repoRoot = path.resolve(__dirname, '../../..');

function readJson(relative: string): any {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relative), 'utf-8')) as any;
}

function promptConfig(host: 'claude' | 'cursor' | 'codex'): any {
  const prompt = AGENT_PROMPTS[host];
  return JSON.parse(prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1)) as any;
}

describe('coverage truth: templates match the published matrix (#343)', () => {
  test('Claude matcher includes Glob/Grep/Notebook tools in every copy', () => {
    const matcherOf = (config: any): string => config.hooks.PreToolUse[0].matcher as string;
    const copies = [
      matcherOf(HOST_CONFIGS.claude.config),
      matcherOf(promptConfig('claude')),
      matcherOf(readJson('examples/claude-code/settings.json')),
      matcherOf(readJson('examples/starter/.claude/settings.json')),
    ];
    for (const matcher of copies) {
      for (const token of ['Glob', 'Grep', 'NotebookEdit', 'NotebookRead', 'WebFetch']) {
        expect(matcher).toContain(token);
      }
    }
    const hooksDoc = fs.readFileSync(path.join(repoRoot, 'docs/hooks.md'), 'utf-8');
    expect(hooksDoc).toContain('NotebookEdit|NotebookRead|Glob|Grep');
    const gettingStarted = fs.readFileSync(path.join(repoRoot, 'docs/getting-started.md'), 'utf-8');
    expect(gettingStarted).toContain('NotebookEdit|NotebookRead|Glob|Grep');
  });

  test('Notebook payloads map to governed file actions', () => {
    const now = new Date('2026-12-14T00:00:00Z');
    expect(
      mapHookAction(
        { tool_name: 'NotebookEdit', tool_input: { notebook_path: '/repo/n.ipynb' } },
        now,
      ),
    ).toMatchObject({ actionName: 'write_file', parameters: { path: '/repo/n.ipynb' } });
    expect(
      mapHookAction(
        { tool_name: 'NotebookRead', tool_input: { notebook_path: '/repo/n.ipynb' } },
        now,
      ),
    ).toMatchObject({ actionName: 'read_file', parameters: { path: '/repo/n.ipynb' } });
  });

  test('Cursor templates register beforeMCPExecution with failClosed', () => {
    const copies = [
      HOST_CONFIGS.cursor.config,
      promptConfig('cursor'),
      readJson('examples/cursor/hooks.json'),
    ];
    for (const config of copies) {
      const entries = (config as any).hooks.beforeMCPExecution as Array<any>;
      expect(entries).toHaveLength(1);
      expect(entries[0].failClosed).toBe(true);
      expect(String(entries[0].command)).toContain('hook cursor');
    }
    const hooksDoc = fs.readFileSync(path.join(repoRoot, 'docs/hooks.md'), 'utf-8');
    expect(hooksDoc).toContain('"beforeMCPExecution"');
  });
});
