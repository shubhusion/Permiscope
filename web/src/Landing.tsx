import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import CopyButton from './CopyButton';
import { track } from './analytics';

const REPO = 'https://github.com/shubhusion/Permiscope';
const NPM = 'https://www.npmjs.com/package/permiscope';
const CONSOLE = '#/console/overview';
const DOCS = `${REPO}/blob/main/docs/README.md`;
const START = `${REPO}/blob/main/docs/getting-started.md`;
const HOOKS = `${REPO}/blob/main/docs/hooks.md`;

const INSTALL = {
  npm: 'npm install permiscope@latest',
  pnpm: 'pnpm add permiscope@latest',
  yarn: 'yarn add permiscope@latest',
  bun: 'bun add permiscope@latest',
} as const;
type Manager = keyof typeof INSTALL;

const AGENT_PROMPT = `Install permiscope@latest in this project. Detect which coding agent host this workspace uses by checking for .claude/, .cursor/, .codex/, .opencode/ or opencode.json. Write the matching config below into that host's config file. If the file exists, merge the Permiscope entry and keep every other hook. Do not commit anything. Then run "npx permiscope@latest --demo" and summarize the allowed and blocked actions. Ask before changing files outside the host config directory or package.json.

Claude Code (.claude/settings.json):
{"hooks":{"PreToolUse":[{"matcher":"Bash|PowerShell|Write|Edit|Read|WebFetch","hooks":[{"type":"command","command":"npx","args":["-y","permiscope@latest","hook"],"timeout":30}]}]}}

Cursor (.cursor/hooks.json):
{"version":1,"hooks":{"beforeShellExecution":[{"command":"npx -y permiscope@latest hook cursor","matcher":"curl|wget|rm|npm|git|node|python","timeout":30,"failClosed":true}],"beforeReadFile":[{"command":"npx -y permiscope@latest hook cursor","failClosed":true}],"preToolUse":[{"command":"npx -y permiscope@latest hook cursor","matcher":"Shell|Read|Write|Edit|Delete|Grep|MCP:","failClosed":true}]}}

Codex (.codex/hooks.json):
{"hooks":{"PreToolUse":[{"matcher":"Bash|apply_patch|Write|Edit|mcp__.*","hooks":[{"type":"command","command":"npx -y permiscope@latest hook codex","timeout":30,"statusMessage":"Checking Permiscope policy"}]}],"PermissionRequest":[{"matcher":"Bash|apply_patch|Write|Edit","hooks":[{"type":"command","command":"npx -y permiscope@latest hook codex"}]}]}}

OpenCode (.opencode/plugins/permiscope + opencode.json):
The OpenCode plugin is a local plugin in the Permiscope repository, not in the npm package. If a Permiscope checkout is available, copy plugins/opencode into .opencode/plugins/permiscope. Otherwise ask before cloning https://github.com/shubhusion/Permiscope. Then write this opencode.json:
{"plugins":[{"package":"./.opencode/plugins/permiscope","options":{"approvalMode":"deny"}}]}
See https://github.com/shubhusion/Permiscope/blob/main/docs/hooks.md#opencode for details.`;

const DEMO_COMMAND = 'npx permiscope@latest --demo';

const TS_SNIPPET = `import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();

const content = await gate.act('run_command', {
  command: 'echo hello',
});
// -> "hello"`;

interface FixtureStats {
  passed: number;
  total: number;
  chainValid: boolean;
}

function ExternalIcon({ newTab = false }: { newTab?: boolean }) {
  return (
    <>
      <svg className="external-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M6 3h7v7M13 3 4 12" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      {newTab ? <span className="sr-only"> (opens in a new tab)</span> : null}
    </>
  );
}

function brandLogoStyle(logo: string) {
  const url = `url(${import.meta.env.BASE_URL}logos/${logo})`;
  return { maskImage: url, WebkitMaskImage: url };
}

function useFixtureStats(): FixtureStats | null {
  const [stats, setStats] = useState<FixtureStats | null>(null);
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}fixtures/demo.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`Fixture unavailable: ${response.status}`);
        return response.json() as Promise<{
          eval: { passed: number; total: number };
          chain: { valid: boolean };
        }>;
      })
      .then((fixture) => {
        if (active) {
          setStats({
            passed: fixture.eval.passed,
            total: fixture.eval.total,
            chainValid: fixture.chain.valid,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return stats;
}

const PROBLEMS = [
  {
    number: '01',
    risk: 'An agent tries “rm -rf .”',
    answer: 'Blocked before it runs',
    detail:
      'Commands are parsed into argv and matched against an executable allowlist. Operators, substitution and interpreters fail closed.',
  },
  {
    number: '02',
    risk: 'One approval covers a thousand calls',
    answer: 'One grant, one action',
    detail:
      'Sensitive actions pause for a human. Grants are single-use and TTL-bound, so consent cannot be replayed.',
  },
  {
    number: '03',
    risk: 'You need to prove what happened',
    answer: 'Signed evidence, not a screenshot',
    detail:
      'Intent and result records are hash-linked by default and HMAC-signed when a signing key is configured. Segment heads make tail truncation visible to verifiers.',
  },
  {
    number: '04',
    risk: 'Every agent uses different tools',
    answer: 'One policy engine in every runtime',
    detail:
      'Use the TypeScript adapter, the HTTP sidecar, the MCP wrapper, or native hooks for Claude Code, Cursor and Codex.',
  },
  {
    number: '05',
    risk: 'Security claims without evidence',
    answer: 'A corpus that runs on every CI job',
    detail:
      'The numbers on this page come from a generated fixture, not from hand-typed marketing copy.',
  },
];

interface Host {
  name: string;
  command: string;
  note: string;
  href: string;
  logo?: string;
  wordmark?: string;
}

const HOSTS: Host[] = [
  {
    name: 'Claude Code',
    command: 'permiscope hook',
    note: 'PreToolUse decisions for Bash, Write, Edit and Read.',
    href: `${HOOKS}#claude-code`,
    logo: 'claude.svg',
  },
  {
    name: 'Cursor',
    command: 'permiscope hook cursor',
    note: 'Shell, file and MCP hooks with fail-closed verdicts.',
    href: `${HOOKS}#cursor`,
    logo: 'cursor.svg',
  },
  {
    name: 'Codex',
    command: 'permiscope hook codex',
    note: 'PreToolUse and PermissionRequest; approvals stay native.',
    href: `${HOOKS}#codex`,
    wordmark: 'CODEX',
  },
  {
    name: 'OpenCode',
    command: '.opencode/plugins/permiscope',
    note: 'Local plugin; deny, ask or passthrough approval modes.',
    href: `${HOOKS}#opencode`,
    logo: 'opencode.svg',
  },
];

const DECISIONS = [
  { verb: 'run_command', detail: 'npm test', outcome: 'ALLOW', tone: 'allow' },
  { verb: 'read_file', detail: '.env', outcome: 'REQUIRE_APPROVAL', tone: 'ask' },
  { verb: 'write_file', detail: 'config/prod.env', outcome: 'BLOCK', tone: 'block' },
];

function InstallTabs({ idPrefix, onCopy }: { idPrefix: string; onCopy?: () => void }) {
  const managers = Object.keys(INSTALL) as Manager[];
  const [active, setActive] = useState<Manager>('npm');

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : managers.length - 1;
    const next = managers[(index + step) % managers.length];
    setActive(next);
    document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
  };

  return (
    <div className="cmd-block">
      <div className="cmd-tabs" role="tablist" aria-label="Package manager">
        {managers.map((manager, index) => (
          <button
            key={manager}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${manager}`}
            aria-controls={`${idPrefix}-panel`}
            aria-selected={active === manager}
            tabIndex={active === manager ? 0 : -1}
            onClick={() => setActive(manager)}
            onKeyDown={(event) => move(event, index)}
          >
            {manager}
          </button>
        ))}
      </div>
      <div
        className="cmd-panel"
        role="tabpanel"
        id={`${idPrefix}-panel`}
        aria-labelledby={`${idPrefix}-tab-${active}`}
        tabIndex={0}
      >
        <code>{INSTALL[active]}</code>
        <CopyButton
          text={INSTALL[active]}
          label={`Copy ${active} install command`}
          onCopy={onCopy}
        />
      </div>
    </div>
  );
}

export default function Landing() {
  const stats = useFixtureStats();
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = (): void => setMenuOpen(false);

  return (
    <div className="landing">
      <header className="landing-nav">
        <a className="landing-brand" href="#/" onClick={closeMenu}>
          <span className="mark" aria-hidden="true">
            P
          </span>
          <span className="brand-name">PERMISCOPE</span>
        </a>
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="landing-nav-links"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? 'CLOSE' : 'MENU'}
        </button>
        <nav
          id="landing-nav-links"
          className={menuOpen ? 'nav-open' : ''}
          aria-label="Landing sections"
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeMenu();
          }}
        >
          <a href="#how" onClick={closeMenu}>
            How it works
          </a>
          <a href="#hosts" onClick={closeMenu}>
            Hooks
          </a>
          <a href="#agent" onClick={closeMenu}>
            Agent setup
          </a>
          <a href="#start" onClick={closeMenu}>
            Quick start
          </a>
          <a href="#evidence" onClick={closeMenu}>
            Evidence
          </a>
          <a href={CONSOLE} onClick={closeMenu}>
            Console
          </a>
          <a
            className="nav-github"
            href={REPO}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              closeMenu();
              track('github_click');
            }}
          >
            GitHub <ExternalIcon newTab />
          </a>
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">POLICY · APPROVAL · SIGNED EVIDENCE</p>
            <h1>
              Governed <em>side effects</em>
              <br />
              for cooperative agents.
            </h1>
            <p className="hero-lede">
              Permiscope is the gate between your agent and the real world. Every command, file
              write and API call is checked against policy, paused for a human when it matters, and
              recorded with signed evidence.
            </p>
            <div className="hero-terminal" aria-label="Quick start commands">
              <InstallTabs idPrefix="hero-install" onCopy={() => track('install_copy')} />
              <div className="hero-terminal-line">
                <code>
                  <span aria-hidden="true">$ </span>
                  {DEMO_COMMAND}
                </code>
                <CopyButton
                  text={DEMO_COMMAND}
                  label="Copy demo command"
                  onCopy={() => track('demo_copy')}
                />
              </div>
            </div>
            <div className="hero-actions">
              <CopyButton
                text={AGENT_PROMPT}
                label="Copy agent setup prompt"
                className="hero-prompt-copy"
                onCopy={() => track('prompt_copy')}
              >
                COPY AGENT PROMPT
              </CopyButton>
              <a className="btn-ghost" href={CONSOLE} onClick={() => track('console_open')}>
                OPEN THE DEMO CONSOLE
              </a>
            </div>
            <p className="hero-guide">
              <a href={START}>
                60-second setup guide <ExternalIcon />
              </a>
            </p>
            <p className="hero-note">
              Cooperative governance, not a sandbox: it governs actions routed through its gateway
              and cannot stop direct <code>fs</code> calls or spawned processes.{' '}
              <a
                href={`${REPO}/blob/main/docs/adr/0001-cooperative-governance-boundary.md`}
                target="_blank"
                rel="noreferrer"
              >
                See ADR-0001 <ExternalIcon newTab />
              </a>
            </p>
          </div>

          <div
            className="hero-visual"
            role="img"
            aria-label="Example policy decisions: npm test is allowed, reading .env requires approval, and writing to config/prod.env is blocked"
          >
            <div className="scope-card">
              <div className="scope-head">
                <span>POLICY EVALUATION</span>
                <span className="scope-id">policy: default</span>
              </div>
              {DECISIONS.map((row, index) => (
                <div className={`decision-row reveal-${index + 1}`} key={row.detail}>
                  <span className="decision-verb">{row.verb}</span>
                  <code className="decision-detail">{row.detail}</code>
                  <span className={`decision-outcome ${row.tone}`}>{row.outcome}</span>
                </div>
              ))}
              <div className="scope-foot">
                <span className="pulse" aria-hidden="true" />
                <span>{stats ? `${stats.passed}/${stats.total} eval cases` : 'loading eval…'}</span>
                <span className="scope-divider" />
                <span>
                  {stats ? (stats.chainValid ? 'chain verified' : 'chain invalid') : 'verifying…'}
                </span>
              </div>
              <span className="scanline" aria-hidden="true" />
            </div>
            <div className="scope-stamp" aria-hidden="true">
              CHAIN VERIFIED
            </div>
          </div>
        </section>

        <div className="logo-strip" aria-label="Works with Claude Code, Cursor, Codex and OpenCode">
          <span className="logo-strip-label">WORKS WITH</span>
          {HOSTS.map((host) => (
            <span className="logo-strip-item" key={host.name}>
              {host.logo ? (
                <span className="brand-logo" aria-hidden="true" style={brandLogoStyle(host.logo)} />
              ) : (
                <span className="host-wordmark" aria-hidden="true">
                  {host.wordmark}
                </span>
              )}
              {host.logo ? <span>{host.name}</span> : null}
            </span>
          ))}
        </div>

        <section className="flow" aria-label="How a governed action flows">
          <div className="flow-nodes">
            <span className="flow-node">AGENT</span>
            <span className="flow-arrow" aria-hidden="true">
              →
            </span>
            <span className="flow-node flow-core">
              PERMISCOPE
              <small>policy · approval · evidence</small>
            </span>
            <span className="flow-arrow" aria-hidden="true">
              →
            </span>
            <span className="flow-node">TOOLS</span>
          </div>
          <p>Actions routed through the gate are checked, paused when sensitive, and recorded.</p>
        </section>

        <section className="paths" id="paths" aria-label="Choose your integration path">
          <a className="path-card" href="#hosts">
            <span className="path-index">01</span>
            <h2>I use a coding agent</h2>
            <p>
              Native hooks and plugins for Claude Code, Cursor, Codex and OpenCode. No framework
              changes.
            </p>
            <span className="path-link">
              SEE HOOK SETUP{' '}
              <span className="path-arrow" aria-hidden="true">
                →
              </span>
            </span>
          </a>
          <a className="path-card" href="#start">
            <span className="path-index">02</span>
            <h2>I have a custom agent</h2>
            <p>Use the TypeScript adapter, HTTP sidecar, MCP wrapper or Python SDK.</p>
            <span className="path-link">
              SEE QUICK START{' '}
              <span className="path-arrow" aria-hidden="true">
                →
              </span>
            </span>
          </a>
        </section>

        <section className="stat-strip" id="evidence" aria-label="Live project evidence">
          <div>
            <strong>{stats ? `${stats.passed}/${stats.total}` : '—'}</strong>
            <span>adversarial cases passing in CI</span>
          </div>
          <div>
            <strong>{stats ? (stats.chainValid ? 'VALID' : 'INVALID') : '—'}</strong>
            <span>audit chain in the public fixture</span>
          </div>
          <div>
            <strong>MIT</strong>
            <span>open source, no phone-home</span>
          </div>
        </section>

        <section className="features" id="how">
          <div className="section-head">
            <p className="eyebrow">WHAT YOU GET</p>
            <h2>A gate, not a promise.</h2>
            <p>Real agent risks, and the control that answers each one.</p>
          </div>
          <div className="feature-grid">
            {PROBLEMS.map((item, index) => (
              <article className={`feature reveal-${(index % 3) + 1}`} key={item.number}>
                <span className="feature-number">{item.number}</span>
                <h3 className="feature-risk">{item.risk}</h3>
                <p className="feature-answer">{item.answer}</p>
                <p className="feature-detail">{item.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="hosts" id="hosts">
          <div className="section-head">
            <p className="eyebrow">NATIVE INTEGRATIONS</p>
            <h2>Works with the agent you already use.</h2>
            <p>
              Four native integrations, one policy file, one evaluator and one set of decisions. No
              policy logic is duplicated.
            </p>
          </div>
          <div className="host-grid">
            {HOSTS.map((host, index) => (
              <a
                className={`host-card reveal-${index + 1}`}
                href={host.href}
                key={host.name}
                target="_blank"
                rel="noreferrer"
              >
                <span className="host-index">0{index + 1}</span>
                {host.logo ? (
                  <span
                    className="brand-logo host-logo"
                    aria-hidden="true"
                    style={brandLogoStyle(host.logo)}
                  />
                ) : (
                  <span className="host-wordmark" aria-hidden="true">
                    {host.wordmark}
                  </span>
                )}
                <h3>{host.name}</h3>
                <code>{host.command}</code>
                <p>{host.note}</p>
                <span className="host-link" aria-hidden="true">
                  SETUP <ExternalIcon newTab />
                </span>
              </a>
            ))}
          </div>
        </section>

        <section className="agent-setup" id="agent">
          <div className="section-head">
            <p className="eyebrow">LET YOUR AGENT DO IT</p>
            <h2>Paste one prompt. Keep reviewing the diff.</h2>
            <p>
              The agent installs the package, detects your host, writes the hook config and runs the
              demo. Nothing is committed.
            </p>
          </div>
          <div className="prompt-block">
            <div className="code-head">
              <span>AGENT PROMPT</span>
              <span>claude · cursor · codex · opencode</span>
              <CopyButton
                text={AGENT_PROMPT}
                label="Copy agent setup prompt"
                onCopy={() => track('prompt_copy')}
              />
            </div>
            <pre>
              <code>{AGENT_PROMPT}</code>
            </pre>
          </div>
          <a className="btn-ghost" href={START}>
            MANUAL SETUP GUIDE <ExternalIcon />
          </a>
        </section>

        <section className="quickstart" id="start">
          <div className="quickstart-copy">
            <p className="eyebrow">QUICK START</p>
            <h2>One import. One gate.</h2>
            <p>
              Install the package, point your agent's executable actions at the adapter, and let the
              default policy deny everything that is not explicitly safe.
            </p>
            <InstallTabs idPrefix="quick-install" onCopy={() => track('install_copy')} />
            <a
              className="btn-ghost"
              href={`${REPO}#integration-guide`}
              target="_blank"
              rel="noreferrer"
            >
              FULL INTEGRATION GUIDE <ExternalIcon newTab />
            </a>
          </div>
          <div className="code-panel">
            <div className="code-head">
              <span>TYPESCRIPT</span>
              <span>node 24+</span>
            </div>
            <pre>
              <code>{TS_SNIPPET}</code>
            </pre>
            <div className="code-actions">
              <CopyButton text={TS_SNIPPET} label="Copy TypeScript example" />
            </div>
          </div>
        </section>

        <section className="closing">
          <p className="eyebrow">BUILT IN THE OPEN</p>
          <h2>Make your agent's actions reviewable.</h2>
          <p>Read the code, run the eval corpus, and bring the gate into your own loop.</p>
          <div className="hero-actions">
            <a className="btn-primary" href="#start">
              GET STARTED
            </a>
            <a className="btn-ghost" href={REPO} target="_blank" rel="noreferrer">
              STAR ON GITHUB <ExternalIcon newTab />
            </a>
            <a className="btn-ghost" href={NPM} target="_blank" rel="noreferrer">
              VIEW ON NPM
            </a>
            <a
              className="btn-ghost"
              href={`${REPO}/labels/good%20first%20issue`}
              target="_blank"
              rel="noreferrer"
            >
              FIND A FIRST ISSUE
            </a>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>PERMISCOPE · COOPERATIVE GOVERNANCE</span>
        <span className="trademark">
          Host names and logos are trademarks of their respective owners; no endorsement is implied.
        </span>
        <span>
          <a href={NPM} target="_blank" rel="noreferrer">
            npm
          </a>
          {' · '}
          <a href={DOCS} target="_blank" rel="noreferrer">
            Docs
          </a>
          {' · '}
          <a href={`${REPO}/blob/main/SECURITY.md`} target="_blank" rel="noreferrer">
            Security
          </a>
          {' · '}
          <a href={`${REPO}/blob/main/docs/adr/README.md`} target="_blank" rel="noreferrer">
            Decisions
          </a>
          {' · '}
          <a href={`${REPO}/blob/main/CONTRIBUTING.md`} target="_blank" rel="noreferrer">
            Contributing
          </a>
        </span>
      </footer>
    </div>
  );
}
