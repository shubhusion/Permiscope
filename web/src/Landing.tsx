import { useEffect, useState } from 'react';

const REPO = 'https://github.com/shubhusion/Permiscope';
const NPM = 'https://www.npmjs.com/package/permiscope';
const CONSOLE = '#/console/overview';
const DOCS = `${REPO}/blob/main/docs/README.md`;
const START = `${REPO}/blob/main/docs/getting-started.md`;
const HOOKS = `${REPO}/blob/main/docs/hooks.md`;

interface FixtureStats {
  passed: number;
  total: number;
  chainValid: boolean;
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
    risk: 'An agent tries “rm -r -f /”',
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
      'Intent and result records are hash-linked and HMAC-signed. Segment heads make tail truncation visible to verifiers.',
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
    detail: 'The numbers on this page come from a generated fixture, not from hand-typed marketing copy.',
  },
];

const HOSTS = [
  {
    name: 'Claude Code',
    command: 'permiscope hook',
    note: 'PreToolUse decisions for Bash, Write, Edit and Read.',
    href: `${HOOKS}#claude-code`,
  },
  {
    name: 'Cursor',
    command: 'permiscope hook cursor',
    note: 'Shell, file and MCP hooks with fail-closed verdicts.',
    href: `${HOOKS}#cursor`,
  },
  {
    name: 'Codex',
    command: 'permiscope hook codex',
    note: 'PreToolUse and PermissionRequest; approvals stay native.',
    href: `${HOOKS}#codex`,
  },
];

const DECISIONS = [
  { verb: 'run_command', detail: 'npm test', outcome: 'ALLOW', tone: 'allow' },
  { verb: 'write_file', detail: '/etc/passwd', outcome: 'GUARDRAIL_PATH', tone: 'block' },
  { verb: 'run_command', detail: 'curl -d @id_rsa', outcome: 'BLOCK', tone: 'block' },
];

export default function Landing() {
  const stats = useFixtureStats();

  return (
    <div className="landing">
      <header className="landing-nav">
        <a className="landing-brand" href="#/">
          <span className="mark" aria-hidden="true">P</span>
          <span className="brand-name">PERMISCOPE</span>
        </a>
        <nav aria-label="Landing sections">
          <a href="#how">How it works</a>
          <a href="#hosts">Hooks</a>
          <a href="#start">Quick start</a>
          <a href="#evidence">Evidence</a>
          <a href={CONSOLE}>Console</a>
          <a className="nav-github" href={REPO} target="_blank" rel="noreferrer">GitHub ↗</a>
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">POLICY · APPROVAL · SIGNED EVIDENCE</p>
            <h1>
              Governed <em>side effects</em><br />for cooperative agents.
            </h1>
            <p className="hero-lede">
              Permiscope is the gate between your agent and the real world. Every command,
              file write and API call is checked against policy, paused for a human when it
              matters, and recorded with signed evidence.
            </p>
            <div className="hero-actions">
              <a className="btn-primary" href={START}>START IN 60 SECONDS <span aria-hidden="true">→</span></a>
              <a className="btn-ghost" href={CONSOLE}>TRY THE LIVE CONSOLE</a>
            </div>
            <p className="hero-note">
              Cooperative governance, not a sandbox: it governs actions routed through its
              gateway and cannot stop direct <code>fs</code> calls or spawned processes.{' '}
              <a href={`${REPO}/blob/main/docs/adr/0001-cooperative-governance-boundary.md`} target="_blank" rel="noreferrer">See ADR-0001 ↗</a>
            </p>
          </div>

          <div
            className="hero-visual"
            role="img"
            aria-label="Example policy decisions: npm test is allowed, writing to /etc/passwd is blocked, and a curl upload is blocked"
          >
            <div className="scope-card">
              <div className="scope-head">
                <span>POLICY EVALUATION</span>
                <span className="scope-id">default@scope-02</span>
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
                <span>{stats ? (stats.chainValid ? 'chain verified' : 'chain invalid') : 'verifying…'}</span>
              </div>
              <span className="scanline" aria-hidden="true" />
            </div>
            <div className="scope-stamp" aria-hidden="true">SIGNED EVIDENCE</div>
          </div>
        </section>

        <ol className="steps" aria-label="Three steps to a governed action">
          <li>
            <span>01 · INSTALL</span>
            <code>npm install permiscope@2.1.0</code>
            <p>One package, no agent framework changes.</p>
          </li>
          <li>
            <span>02 · GOVERN</span>
            <code>await gate.act(...)</code>
            <p>Route one action through the default policy.</p>
          </li>
          <li>
            <span>03 · VERIFY</span>
            <code>npx permiscope --demo</code>
            <p>See an allow, a block and the audit trail.</p>
          </li>
        </ol>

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
            <p>Three host adapters, one evaluator, one set of decisions. No policy logic is duplicated.</p>
          </div>
          <div className="host-grid">
            {HOSTS.map((host, index) => (
              <a className={`host-card reveal-${index + 1}`} href={host.href} key={host.name} target="_blank" rel="noreferrer">
                <span className="host-index">0{index + 1}</span>
                <h3>{host.name}</h3>
                <code>{host.command}</code>
                <p>{host.note}</p>
                <span className="host-link" aria-hidden="true">SETUP ↗</span>
              </a>
            ))}
          </div>
        </section>

        <section className="quickstart" id="start">
          <div className="quickstart-copy">
            <p className="eyebrow">QUICK START</p>
            <h2>One import. One gate.</h2>
            <p>
              Install the package, point your agent's executable actions at the adapter,
              and let the default policy deny everything that is not explicitly safe.
            </p>
            <a className="btn-ghost" href={`${REPO}#integration-guide`} target="_blank" rel="noreferrer">FULL INTEGRATION GUIDE ↗</a>
          </div>
          <div className="code-panel">
            <div className="code-head"><span>TERMINAL</span><span>node 24+</span></div>
            <pre><code>{`npm install permiscope

import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();

const content = await gate.act('run_command', {
  command: 'echo hello',
});
// -> "hello"`}</code></pre>
          </div>
        </section>

        <section className="closing">
          <p className="eyebrow">BUILT IN THE OPEN</p>
          <h2>Make your agent's actions reviewable.</h2>
          <p>Read the code, run the eval corpus, and bring the gate into your own loop.</p>
          <div className="hero-actions">
            <a className="btn-primary" href={REPO} target="_blank" rel="noreferrer">STAR ON GITHUB <span aria-hidden="true">↗</span></a>
            <a className="btn-ghost" href={NPM} target="_blank" rel="noreferrer">VIEW ON NPM</a>
            <a className="btn-ghost" href={`${REPO}/labels/good%20first%20issue`} target="_blank" rel="noreferrer">FIND A FIRST ISSUE</a>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>PERMISCOPE · COOPERATIVE GOVERNANCE</span>
        <span>
          <a href={DOCS} target="_blank" rel="noreferrer">Docs</a>
          {' · '}
          <a href={`${REPO}/blob/main/SECURITY.md`} target="_blank" rel="noreferrer">Security</a>
          {' · '}
          <a href={`${REPO}/blob/main/docs/adr/README.md`} target="_blank" rel="noreferrer">Decisions</a>
          {' · '}
          <a href={`${REPO}/blob/main/CONTRIBUTING.md`} target="_blank" rel="noreferrer">Contributing</a>
        </span>
      </footer>
    </div>
  );
}
