import { useEffect, useState } from 'react';
import CopyButton from './CopyButton';
import Tabs from './Tabs';
import { track } from './analytics';
import { usePackageManager } from './packageManager';
import { AGENT_PROMPTS, DEMO_COMMAND, INSTALL, type HostKey, type Manager } from './snippets';
import { snippets } from 'virtual:permiscope-snippets';

const REPO = 'https://github.com/shubhusion/Permiscope';
const NPM = 'https://www.npmjs.com/package/permiscope';
const CONSOLE = '#/console/overview';
const DOCS = `${import.meta.env.BASE_URL}docs/`;
const API = 'https://shubhusion.github.io/Permiscope/api/';
const LLMS = 'https://shubhusion.github.io/Permiscope/llms.txt';
const START = `${REPO}/blob/main/docs/getting-started.md`;
const HOOKS = `${REPO}/blob/main/docs/hooks.md`;
const FEEDBACK = `${REPO}/blob/main/docs/feedback.md`;
const TELEMETRY = `${REPO}/blob/main/docs/telemetry.md`;

const MANAGER_TABS: readonly { id: Manager; label: string }[] = (
  Object.keys(INSTALL) as Manager[]
).map((id) => ({ id, label: id }));

const HOST_TABS: readonly { id: HostKey; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'codex', label: 'Codex' },
  { id: 'opencode', label: 'OpenCode' },
];

const HOST_FILES: Record<HostKey, string> = {
  claude: '.claude/settings.json',
  cursor: '.cursor/hooks.json',
  codex: '.codex/hooks.json',
  opencode: 'opencode.json',
};

type LanguageKey = 'ts' | 'python' | 'http' | 'mcp';

const LANGUAGE_TABS: readonly { id: LanguageKey; label: string }[] = [
  { id: 'ts', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'http', label: 'HTTP' },
  { id: 'mcp', label: 'MCP' },
];

const LANGUAGE_LABELS: Record<LanguageKey, string> = {
  ts: 'TypeScript',
  python: 'Python',
  http: 'HTTP',
  mcp: 'MCP',
};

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
    command: 'permiscope-opencode-plugin',
    note: 'Local plugin; deny, ask or passthrough approval modes.',
    href: `${HOOKS}#opencode`,
    logo: 'opencode.svg',
  },
];

const DECISIONS = [
  {
    action: 'Run npm test',
    status: 'Allowed',
    tone: 'allow',
    detail: 'The command is on the executable allowlist.',
  },
  {
    action: 'Read .env',
    status: 'Needs review',
    tone: 'ask',
    detail: 'Sensitive file access requires human approval.',
  },
  {
    action: 'Write production config',
    status: 'Blocked',
    tone: 'block',
    detail: 'The target is outside the permitted write scope.',
  },
];

function InstallTabs({ idPrefix, onCopy }: { idPrefix: string; onCopy?: () => void }) {
  const [manager, setManager] = usePackageManager();

  return (
    <Tabs
      idPrefix={idPrefix}
      label="Package manager"
      items={MANAGER_TABS}
      value={manager}
      onChange={setManager}
    >
      <code>{INSTALL[manager]}</code>
      <CopyButton
        text={INSTALL[manager]}
        label={`Copy ${manager} install command`}
        onCopy={onCopy}
      />
    </Tabs>
  );
}

export default function Landing() {
  const stats = useFixtureStats();
  const [menuOpen, setMenuOpen] = useState(false);
  const [host, setHost] = useState<HostKey>('claude');
  const [language, setLanguage] = useState<LanguageKey>('ts');

  const closeMenu = (): void => setMenuOpen(false);

  return (
    <div className="landing">
      <header className="landing-nav">
        <a className="landing-brand" href="#/" onClick={closeMenu}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="32" height="32" alt="" />
          <span className="brand-name">Permiscope</span>
        </a>
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="landing-nav-links"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? 'Close' : 'Menu'}
        </button>
        <nav
          id="landing-nav-links"
          className={menuOpen ? 'nav-open' : ''}
          aria-label="Landing sections"
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeMenu();
          }}
        >
          <a href="#workflow" onClick={closeMenu}>
            How it works
          </a>
          <a href="#hosts" onClick={closeMenu}>
            Hooks
          </a>
          <a href={DOCS} onClick={closeMenu}>
            Docs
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
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Decide what your AI agent can do.</h1>
            <p className="hero-lede">
              Check actions against policy, ask for approval when needed, and record signed
              evidence.
            </p>
            <div className="hero-actions">
              <a
                className="btn-primary"
                href="#/console/scenario"
                onClick={() => track('console_open')}
              >
                Try the demo <span aria-hidden="true">→</span>
              </a>
              <a className="btn-ghost" href="#agent">
                Set up your agent
              </a>
            </div>
          </div>
          <section className="hero-visual scope-card" aria-labelledby="example-title">
            <header className="example-header">
              <h2 id="example-title">Example run</h2>
              <span>Sample data</span>
            </header>
            {DECISIONS.map(({ action, status, tone, detail }) => (
              <details key={action} className="example-decision" open={tone === 'ask'}>
                <summary>
                  <span className="example-action">{action}</span>
                  <span className={`example-status example-status-${tone}`}>{status}</span>
                </summary>
                <p>{detail}</p>
              </details>
            ))}
            <p className="example-footer">
              <a href="#/console/chain">Inspect the sample audit chain</a>
            </p>
          </section>
        </section>

        <section className="landing-workflow" id="workflow" aria-labelledby="workflow-title">
          <h2 id="workflow-title">From request to evidence</h2>
          <ol>
            <li>
              <h3>Policy check</h3>
              <p>Check the requested action against your rules.</p>
            </li>
            <li>
              <h3>Human review</h3>
              <p>Pause for approval when policy requires it.</p>
            </li>
            <li>
              <h3>Signed record</h3>
              <p>Record what happened with a signing key configured.</p>
            </li>
          </ol>
          <p className="hero-note">
            Permiscope governs actions routed through its gateway.{' '}
            <a href={`${REPO}/blob/main/docs/adr/0001-cooperative-governance-boundary.md`}>
              Read the trust boundary
            </a>
          </p>
        </section>

        <section className="landing-demo" id="demo" aria-labelledby="demo-heading">
          <div className="section-head">
            <h2 id="demo-heading">Explore a governed run</h2>
            <p>Inspect sample decisions, a verified audit chain, and the scenario timeline.</p>
          </div>
          <a className="btn-ghost" href={CONSOLE} onClick={() => track('console_open')}>
            Open demo console
          </a>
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
            <span>open source, no phone-home by default</span>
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
              <span>{HOST_FILES[host]}</span>
              <CopyButton
                text={AGENT_PROMPTS[host]}
                label={`Copy ${host} agent setup prompt`}
                onCopy={() => track('prompt_copy')}
              />
            </div>
            <Tabs
              idPrefix="agent-host"
              label="Agent host"
              items={HOST_TABS}
              value={host}
              onChange={setHost}
              className="host-tabs"
              panelClassName="host-panel"
            >
              {/* Generated from our own constants at build time; no user input. */}
              <div dangerouslySetInnerHTML={{ __html: snippets[`prompt-${host}`].html }} />
            </Tabs>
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
            <div className="setup-demo-command">
              <code>{DEMO_COMMAND}</code>
              <CopyButton
                text={DEMO_COMMAND}
                label="Copy demo command"
                onCopy={() => track('demo_copy')}
              />
            </div>
            <p className="quickstart-note">
              Python and HTTP use the loopback sidecar; MCP wraps an MCP client.
            </p>
            <a
              className="btn-ghost"
              href={`${REPO}#integration-guide`}
              target="_blank"
              rel="noreferrer"
            >
              FULL INTEGRATION GUIDE <ExternalIcon newTab />
            </a>
          </div>
          <Tabs
            idPrefix="quick-language"
            label="Integration language"
            items={LANGUAGE_TABS}
            value={language}
            onChange={setLanguage}
            className="code-tabs-block"
            panelClassName="code-tab-panel"
          >
            <div className="code-panel">
              <div className="code-head">
                <span>{LANGUAGE_LABELS[language].toUpperCase()}</span>
                <span>
                  {language === 'python' || language === 'http'
                    ? 'sidecar'
                    : language === 'mcp'
                      ? 'mcp client'
                      : 'node 24+'}
                </span>
              </div>
              {/* Generated from our own constants at build time; no user input. */}
              <div dangerouslySetInnerHTML={{ __html: snippets[language].html }} />
              <div className="code-actions">
                <CopyButton text={snippets[language].raw} label={`Copy ${language} example`} />
              </div>
            </div>
          </Tabs>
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
          <a href={DOCS}>Documentation</a>
          {' · '}
          <a href={API} target="_blank" rel="noreferrer">
            API
          </a>
          {' · '}
          <a href={LLMS} target="_blank" rel="noreferrer">
            llms.txt
          </a>
          {' · '}
          <a href={FEEDBACK} target="_blank" rel="noreferrer">
            Feedback
          </a>
          {' · '}
          <a href={TELEMETRY} target="_blank" rel="noreferrer">
            Telemetry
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
