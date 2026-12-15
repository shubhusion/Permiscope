import { useEffect, useRef, useState } from 'react';
import CopyButton from './CopyButton';
import Tabs from './Tabs';
import { track } from './analytics';
import { usePackageManager } from './packageManager';
import { AGENT_PROMPTS, DEMO_COMMAND, INSTALL, type HostKey, type Manager } from './snippets';
import { snippets } from 'virtual:permiscope-snippets';

const REPO = 'https://github.com/shubhusion/Permiscope';
const NPM = 'https://www.npmjs.com/package/permiscope';
const BASE = import.meta.env.BASE_URL;
const DOCS = `${BASE}docs/`;
const guide = (page: string, anchor = '') => `${DOCS}${page}.html${anchor ? `#${anchor}` : ''}`;

const MANAGER_TABS: readonly { id: Manager; label: string }[] = (
  Object.keys(INSTALL) as Manager[]
).map((id) => ({ id, label: id }));

const HOSTS: readonly { id: HostKey; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'codex', label: 'Codex' },
  { id: 'opencode', label: 'OpenCode V2' },
];

function BrandMark({ name }: { name: HostKey | 'github' }) {
  return (
    <img className="brand-mark" src={`${BASE}logos/${name}.svg`} width="16" height="16" alt="" />
  );
}

const HOST_TABS = HOSTS.map((host) => ({ ...host, icon: <BrandMark name={host.id} /> }));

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

const INTEGRATION_SETUP: Record<LanguageKey, { prerequisite: string; anchor: string }> = {
  ts: {
    prerequisite: 'Use Node.js 24+ and install the TypeScript SDK in your project.',
    anchor: '',
  },
  python: {
    prerequisite:
      'Use Python 3.10+ and install the Python SDK. Start the sidecar locally with Node.js 24+ and use the same token in your Python client.',
    anchor: 'language-agnostic-sidecar',
  },
  http: {
    prerequisite:
      'Start the sidecar locally with Node.js 24+. Set its bearer token and audit signing secret before running the curl example.',
    anchor: 'language-agnostic-sidecar',
  },
  mcp: {
    prerequisite:
      'Use Node.js 24+, install the package, and supply an initialized MCP client to the wrapper.',
    anchor: 'mcp-tool-calls',
  },
};

const PYTHON_INSTALL = 'python -m pip install permiscope';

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

function ActionArrow({ down = false }: { down?: boolean }) {
  return (
    <svg
      className={down ? 'action-arrow action-arrow-down' : 'action-arrow'}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 8h10m-4-4 4 4-4 4" />
    </svg>
  );
}

const HOST_ANCHORS: Record<HostKey, string> = {
  claude: 'claude-code',
  cursor: 'cursor',
  codex: 'codex',
  opencode: 'opencode',
};

const HOST_COVERAGE: Record<HostKey, string> = {
  claude: 'PreToolUse checks configured shell, file, and WebFetch tools.',
  cursor: 'Configured shell, file, and MCP hooks report policy decisions to Cursor.',
  codex: 'PreToolUse checks tool calls. Codex handles native permission prompts.',
  opencode:
    'The plugin checks supported tools. Its approval mode controls how review requests are handled.',
};

function ApprovalExample() {
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(null);
  const approve = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const interacted = useRef(false);
  const approved = decision === 'approved';

  useEffect(() => {
    if (interacted.current) {
      (decision ? result.current : approve.current)?.focus({ preventScroll: true });
    }
  }, [decision]);

  const review = (next: typeof decision) => {
    interacted.current = true;
    setDecision(next);
  };

  return (
    <section
      className="hero-visual scope-card"
      id="sample-approval"
      tabIndex={-1}
      aria-labelledby="example-title"
    >
      <header className="example-header">
        <h2 id="example-title">Review a report export</h2>
        <span>Simulation</span>
      </header>
      <p className="example-target">
        The agent requests an operations report export. Policy requires a human decision before the
        export can run.
      </p>
      {decision ? (
        <div className="example-result">
          <p ref={result} tabIndex={-1}>
            <strong>{approved ? 'Approved' : 'Rejected'}</strong>
            {' · '}
            {approved ? 'The simulated export completed.' : 'The simulated export was blocked.'}
          </p>
          <h3>Sample audit record</h3>
          <dl aria-label="Sample audit record">
            <dt>Action</dt>
            <dd>
              <code>export_report</code>
            </dd>
            <dt>Policy</dt>
            <dd>Approval required</dd>
            <dt>Review</dt>
            <dd>{approved ? 'APPROVED' : 'REJECTED'}</dd>
            <dt>Outcome</dt>
            <dd>{approved ? 'completed' : 'failed_before_execution'}</dd>
          </dl>
          <div className="example-result-actions">
            <button className="btn-ghost" type="button" onClick={() => review(null)}>
              Reset simulation
            </button>
            <a className="text-action" href={guide('approval-starter', 'verify-the-evidence')}>
              Verify a real audit record <ActionArrow />
            </a>
          </div>
        </div>
      ) : (
        <div className="example-actions">
          <button
            ref={approve}
            className="btn-ghost example-approve"
            type="button"
            onClick={() => review('approved')}
          >
            Approve sample
          </button>
          <button
            className="btn-ghost example-reject"
            type="button"
            onClick={() => review('rejected')}
          >
            Reject sample
          </button>
        </div>
      )}
      <p className="example-footer" id="evidence">
        <a href="#/console/scenario" onClick={() => track('console_open')}>
          Explore sample decisions
        </a>
      </p>
    </section>
  );
}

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

const LANDING_THEME_KEY = 'permiscope:landing-theme';

function readLandingDarkMode(): boolean {
  try {
    return window.localStorage.getItem(LANDING_THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(readLandingDarkMode);
  const [host, setHost] = useState<HostKey>('claude');
  const [language, setLanguage] = useState<LanguageKey>('ts');

  const menuToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Direct fragment links may arrive before React has rendered the sections.
    const revealSetup = (initial = false) => {
      const fragment = window.location.hash.slice(1);
      const target = document.getElementById(fragment);
      const disclosure = target?.closest('details');
      if (disclosure) disclosure.open = true;
      if (initial || disclosure) target?.scrollIntoView();
    };

    revealSetup(true);
    const onHashChange = () => revealSetup();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const closeMenu = (): void => setMenuOpen(false);

  const toggleDarkMode = (): void => {
    const next = !darkMode;
    setDarkMode(next);
    try {
      window.localStorage.setItem(LANDING_THEME_KEY, next ? 'dark' : 'light');
    } catch {
      // The theme still works for this visit when storage is unavailable.
    }
  };

  return (
    <div className="landing" data-theme={darkMode ? 'dark' : 'light'}>
      <header
        className="landing-nav"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            closeMenu();
            menuToggle.current?.focus();
          }
        }}
      >
        <a className="landing-brand" href={import.meta.env.BASE_URL}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="32" height="32" alt="" />
          <span className="brand-name">Permiscope</span>
        </a>
        <button
          type="button"
          className="nav-toggle"
          ref={menuToggle}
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
        >
          <a href="#demo" onClick={closeMenu}>
            Run locally
          </a>
          <a href="#paths" onClick={closeMenu}>
            Setup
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
            <BrandMark name="github" /> GitHub <ExternalIcon newTab />
          </a>
        </nav>
        <button
          className="landing-theme-toggle"
          type="button"
          aria-label="Dark mode"
          aria-pressed={darkMode}
          title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={toggleDarkMode}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            aria-hidden="true"
            focusable="false"
          >
            {darkMode ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2" />
              </>
            ) : (
              <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1a9 9 0 1 0 10.2 10.2Z" />
            )}
          </svg>
        </button>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Decide what your AI agent can do.</h1>
            <p className="hero-lede">
              Set rules for your agent’s actions, require human approval for sensitive requests, and
              verify the audit record afterward.
            </p>
            <div className="hero-actions">
              <a className="btn-primary" href="#sample-approval">
                Try a sample approval <ActionArrow />
              </a>
              <a className="text-action" href="#paths">
                Choose your setup <ActionArrow down />
              </a>
            </div>
          </div>
          <ApprovalExample />
          <aside className="landing-boundary" id="workflow" aria-label="Governance scope">
            <p id="how">
              Permiscope checks actions routed through its gateway or supported integrations. Use
              OS-level isolation for sandboxing.{' '}
              <a href={guide('security-model')}>Read the security model</a>
            </p>
            <a href="#/console/chain">View a sample audit chain</a>
          </aside>
        </section>

        <section className="landing-demo" id="demo" tabIndex={-1} aria-labelledby="demo-heading">
          <div className="section-head">
            <h2 id="demo-heading">Run the demo locally</h2>
            <p>Use Node.js 24+ to see an allowed command and a policy block.</p>
            <a href={guide('approval-starter')}>Try the human approval walkthrough</a>
            <a href="./demo/index.html">Watch the 36-second demo</a>
            <a href="./demo/receipt.html">See a Claude Code activity receipt</a>
          </div>
          <div className="setup-demo-command">
            <code>{DEMO_COMMAND}</code>
            <CopyButton
              text={DEMO_COMMAND}
              label="Copy demo command"
              onCopy={() => track('demo_copy')}
            />
          </div>
        </section>

        <section className="paths" id="paths" tabIndex={-1} aria-labelledby="setup-title">
          <h2 id="setup-title">Choose your setup</h2>
          <div className="setup-paths">
            <div>
              <h3>Coding agents</h3>
              <p>Connect your coding agent with its native integration.</p>
              <ul className="setup-hosts" aria-label="Supported coding agents" role="list">
                {HOSTS.map(({ id, label }) => (
                  <li key={id}>
                    <BrandMark name={id} /> {label}
                  </li>
                ))}
              </ul>
              <a className="text-action" href={guide('hooks')}>
                Read the coding-agent guide <ActionArrow />
              </a>
            </div>
            <div>
              <h3>Custom agents</h3>
              <p>Integrate through TypeScript, Python, HTTP, or MCP.</p>
              <a className="text-action" href={guide('integrations')}>
                Read the integration guide <ActionArrow />
              </a>
            </div>
          </div>
        </section>

        <details className="setup-disclosure" id="hosts">
          <summary id="agent">Set up your coding agent</summary>
          <section className="agent-setup" aria-labelledby="agent-title">
            <div className="section-head">
              <h2 id="agent-title">Host configuration</h2>
              <p>Choose your agent, copy the prompt, and review the changes it proposes.</p>
            </div>
            <div className="prompt-block">
              <Tabs
                idPrefix="agent-host"
                label="Agent host"
                items={HOST_TABS}
                value={host}
                onChange={setHost}
                className="host-tabs"
                panelClassName="host-panel"
              >
                <div className="code-head">
                  <code>{HOST_FILES[host]}</code>
                  <CopyButton
                    text={AGENT_PROMPTS[host]}
                    label={`Copy ${host} agent setup prompt`}
                    onCopy={() => track('prompt_copy')}
                  >
                    Copy setup prompt
                  </CopyButton>
                </div>
                {/* Generated from our own constants at build time; no user input. */}
                <details className="prompt-preview">
                  <summary>Preview prompt</summary>
                  <div dangerouslySetInnerHTML={{ __html: snippets[`prompt-${host}`].html }} />
                </details>
              </Tabs>
            </div>
            <div className="setup-verification">
              <h3>Verify setup</h3>
              <p>{HOST_COVERAGE[host]}</p>
              {host === 'opencode' && (
                <p>
                  Run <code>opencode --version</code> first and confirm it reports 2.x. OpenCode 1.x
                  cannot load this plugin. A successful config check only confirms the entry exists.
                </p>
              )}
              <p>
                From the project root, run this command and look for “Permiscope entry found” next
                to <code>{HOST_FILES[host]}</code>.
              </p>
              <div className="setup-demo-command">
                <code>{`npx permiscope@latest doctor --host=${host}`}</code>
                <CopyButton
                  text={`npx permiscope@latest doctor --host=${host}`}
                  label="Copy verification command"
                />
              </div>
              <p>
                Doctor checks the config. To confirm actions reach the integration, try a covered
                tool and check the decision log using the host guide.
              </p>
              <a className="btn-ghost" href={guide('hooks', HOST_ANCHORS[host])}>
                Read setup guide
              </a>
              <a href={guide('getting-started', 'troubleshooting')}>Troubleshoot setup</a>
            </div>
          </section>
        </details>

        <details className="setup-disclosure" id="start">
          <summary>Integrate a custom agent</summary>
          <section className="quickstart" aria-label="Custom-agent examples">
            <Tabs
              idPrefix="quick-language"
              label="Integration language"
              items={LANGUAGE_TABS}
              value={language}
              onChange={setLanguage}
              className="code-tabs-block"
              panelClassName="code-tab-panel"
            >
              <div className="integration-prerequisites">
                <h3>Before you run this example</h3>
                <p>{INTEGRATION_SETUP[language].prerequisite}</p>
                {(language === 'ts' || language === 'mcp') && (
                  <InstallTabs idPrefix="quick-install" onCopy={() => track('install_copy')} />
                )}
                {language === 'python' && (
                  <div className="setup-demo-command">
                    <code>{PYTHON_INSTALL}</code>
                    <CopyButton
                      text={PYTHON_INSTALL}
                      label="Copy Python install command"
                      onCopy={() => track('install_copy')}
                    />
                  </div>
                )}
                <a
                  className="btn-ghost"
                  href={guide('integrations', INTEGRATION_SETUP[language].anchor)}
                >
                  {language === 'python' || language === 'http'
                    ? 'Configure the sidecar'
                    : 'Full integration guide'}
                </a>
              </div>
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
        </details>
      </main>

      <footer className="landing-footer">
        <div className="footer-identity">
          <a className="landing-brand" href={BASE}>
            <img src={`${BASE}favicon.svg`} width="32" height="32" alt="" />
            <span className="brand-name">Permiscope</span>
          </a>
          <p>Open-source policy, approvals, and audit evidence for AI agents.</p>
        </div>
        <nav aria-label="Footer">
          <div>
            <h2>Docs</h2>
            <ul>
              <li>
                <a href={DOCS}>Documentation</a>
              </li>
              <li>
                <a href={guide('getting-started')}>Getting started</a>
              </li>
              <li>
                <a href={`${BASE}api/`}>API reference</a>
              </li>
              <li>
                <a href={guide('getting-started', 'troubleshooting')}>Troubleshooting</a>
              </li>
            </ul>
          </div>
          <div>
            <h2>Project</h2>
            <ul>
              <li>
                <a className="footer-github" href={REPO}>
                  <BrandMark name="github" /> GitHub
                </a>
              </li>
              <li>
                <a href={NPM}>npm package</a>
              </li>
              <li>
                <a href={`${REPO}/blob/main/CONTRIBUTING.md`}>Contributing</a>
              </li>
              <li>
                <a href={`${REPO}/issues/new/choose`}>Report an issue</a>
              </li>
            </ul>
          </div>
          <div>
            <h2>Security</h2>
            <ul>
              <li>
                <a href={guide('security-model')}>Security model</a>
              </li>
              <li>
                <a href={guide('telemetry')}>Telemetry</a>
              </li>
            </ul>
          </div>
        </nav>
        <div className="footer-meta">
          <a href={`${REPO}/blob/main/LICENSE`}>MIT License</a>
        </div>
      </footer>
    </div>
  );
}
