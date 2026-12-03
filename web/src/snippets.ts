/** Static onboarding snippets. The Vite plugin highlights these at build time. */

export const INSTALL = {
  npm: 'npm install permiscope@latest',
  pnpm: 'pnpm add permiscope@latest',
  yarn: 'yarn add permiscope@latest',
  bun: 'bun add permiscope@latest',
} as const;
export type Manager = keyof typeof INSTALL;

export const DEMO_COMMAND = 'npx permiscope@latest --demo';

export type HostKey = 'claude' | 'cursor' | 'codex' | 'opencode';

const CLAUDE_CONFIG = {
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash|PowerShell|Write|Edit|Read|WebFetch',
        hooks: [
          {
            type: 'command',
            command: 'npx',
            args: ['-y', 'permiscope@latest', 'hook'],
            timeout: 30,
          },
        ],
      },
    ],
  },
};

const CURSOR_CONFIG = {
  version: 1,
  hooks: {
    beforeShellExecution: [
      {
        command: 'npx -y permiscope@latest hook cursor',
        matcher: 'curl|wget|rm|npm|git|node|python',
        timeout: 30,
        failClosed: true,
      },
    ],
    beforeReadFile: [{ command: 'npx -y permiscope@latest hook cursor', failClosed: true }],
    preToolUse: [
      {
        command: 'npx -y permiscope@latest hook cursor',
        matcher: 'Shell|Read|Write|Edit|Delete|Grep|MCP:',
        failClosed: true,
      },
    ],
  },
};

const CODEX_CONFIG = {
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash|apply_patch|Write|Edit|mcp__.*',
        hooks: [
          {
            type: 'command',
            command: 'npx -y permiscope@latest hook codex',
            timeout: 30,
            statusMessage: 'Checking Permiscope policy',
          },
        ],
      },
    ],
    PermissionRequest: [
      {
        matcher: 'Bash|apply_patch|Write|Edit',
        hooks: [
          {
            type: 'command',
            command: 'npx -y permiscope@latest hook codex',
          },
        ],
      },
    ],
  },
};

const OPENCODE_CONFIG = {
  plugins: [
    {
      package: 'permiscope-opencode-plugin',
      options: { approvalMode: 'deny' },
    },
  ],
};

const PROMPT_INTRO =
  'Install permiscope@latest in this project. Detect which coding agent host this ' +
  'workspace uses by checking for .claude/, .cursor/, .codex/, .opencode/ or ' +
  "opencode.json. Write the matching config below into that host's config file. " +
  'If the file exists, merge the Permiscope entry and keep every other hook. ' +
  'Do not commit anything. Then run "npx permiscope@latest --demo" and summarize ' +
  'the allowed and blocked actions. Ask before changing files outside the host ' +
  'config directory or package.json.';

const OPENCODE_NOTE =
  'Install permiscope@latest and permiscope-opencode-plugin@latest in this project. ' +
  'The plugin is a separate npm package and imports only the public permiscope API, ' +
  'so no repository checkout is needed. If it is not published yet, build it with ' +
  '"npm run build:opencode" from a Permiscope checkout and copy plugins/opencode ' +
  'into .opencode/plugins/permiscope. Then write this opencode.json:';

function prompt(config: object, heading: string, note?: string): string {
  return [
    PROMPT_INTRO,
    '',
    heading,
    ...(note ? [note, ''] : []),
    JSON.stringify(config, null, 2),
    '',
    'See https://shubhusion.github.io/Permiscope/docs/hooks.html for details.',
  ].join('\n');
}

export const AGENT_PROMPTS: Record<HostKey, string> = {
  claude: prompt(CLAUDE_CONFIG, 'Claude Code (.claude/settings.json):'),
  cursor: prompt(CURSOR_CONFIG, 'Cursor (.cursor/hooks.json):'),
  codex: prompt(CODEX_CONFIG, 'Codex (.codex/hooks.json):'),
  opencode: prompt(
    OPENCODE_CONFIG,
    'OpenCode (permiscope-opencode-plugin + opencode.json):',
    OPENCODE_NOTE,
  ),
};

export const TS_SNIPPET = `import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();

const content = await gate.act('run_command', {
  command: 'echo hello',
});
// -> "hello"`;

export const PYTHON_SNIPPET = `# Start the local sidecar using the integration guide. Replace dev-token if needed.
from permiscope import Permiscope

scope = Permiscope(token="dev-token")

decision = scope.decide("run_command", {"command": "echo hello"})
result = scope.execute("run_command", {"command": "echo governed"})
print(decision, result["success"])`;

export const HTTP_SNIPPET = `# Start the local sidecar using the integration guide. Replace dev-token if needed.
curl -sS http://127.0.0.1:8787/v1/execute \\
  -H 'Authorization: Bearer dev-token' \\
  -H 'Content-Type: application/json' \\
  -d '{"actionName":"run_command","parameters":{"command":"echo hello"}}'`;

export const MCP_SNIPPET = `import { McpGovernor, defaultMcpPolicy } from 'permiscope';

const governor = new McpGovernor({
  client: mcpClient,
  policy: defaultMcpPolicy(),
  principalId: 'agent-001',
});

const result = await governor.callTool('read_file', { path: 'config.json' });`;

export const SNIPPETS = {
  ts: TS_SNIPPET,
  python: PYTHON_SNIPPET,
  http: HTTP_SNIPPET,
  mcp: MCP_SNIPPET,
  'prompt-claude': AGENT_PROMPTS.claude,
  'prompt-cursor': AGENT_PROMPTS.cursor,
  'prompt-codex': AGENT_PROMPTS.codex,
  'prompt-opencode': AGENT_PROMPTS.opencode,
} as const;

export type SnippetKey = keyof typeof SNIPPETS;

export const SNIPPET_LANGS: Record<SnippetKey, string> = {
  ts: 'typescript',
  python: 'python',
  http: 'bash',
  mcp: 'typescript',
  'prompt-claude': 'json',
  'prompt-cursor': 'json',
  'prompt-codex': 'json',
  'prompt-opencode': 'json',
};
