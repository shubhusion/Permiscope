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
const DOCS = `${REPO}/blob/main/docs/README.md`;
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
  { verb: 'run_command', detail: 'npm test', outcome: 'ALLOW', tone: 'allow' },
  { verb: 'read_file', detail: '.env', outcome: 'REQUIRE_APPROVAL', tone: 'ask' },
  { verb: 'write_file', detail: 'config/prod.env', outcome: 'BLOCK', tone: 'block' },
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
              <a className="btn-primary" href="#agent">
                SET UP MY AGENT
              </a>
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

        <section className="demo" id="demo" aria-label="Permiscope demo recording">
          <div className="section-head">
            <p className="eyebrow">SEE IT RUN</p>
            <h2>Watch the gate decide.</h2>
            <p>
              A short, silent recording: one allowed command, one blocked command, and one governed
              action with a signed record.
            </p>
          </div>
          <div className="demo-frame">
            <video
              className="demo-video"
              controls
              playsInline
              preload="none"
              poster={`${import.meta.env.BASE_URL}banner.png`}
            >
              <source
                src={`${import.meta.env.BASE_URL}demo/permiscope-demo.mp4`}
                type="video/mp4"
              />
              Your browser cannot play this recording.{' '}
              <a href={START}>Read the 60-second setup guide instead</a>.
            </video>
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
          <a href={DOCS} target="_blank" rel="noreferrer">
            Docs
          </a>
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
