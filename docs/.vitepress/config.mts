import { existsSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';

const docsRoot = fileURLToPath(new URL('../', import.meta.url));
const repoRoot = resolve(docsRoot, '..');
const repository = 'https://github.com/shubhusion/Permiscope';
const site = 'https://shubhusion.github.io/Permiscope/';
const base = process.env.VITEPRESS_BASE ?? '/docs/';

export default defineConfig({
  base,
  outDir: '../dist/web/docs',
  title: 'Permiscope Docs',
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}brand-mark.svg` }]],
  description: 'Policy, human approvals, and signed evidence for cooperative agents.',
  rewrites: { 'README.md': 'index.md' },
  // Use the canonical Pages prefix even when building locally under /docs/.
  sitemap: {
    hostname: 'https://shubhusion.github.io',
    transformItems: (items) =>
      items.map((item) => ({ ...item, url: '/Permiscope/docs/' + item.url })),
  },
  markdown: {
    config(md) {
      md.core.ruler.push('permiscope-repository-links', (state) => {
        const source = state.env.realPath ?? state.env.path;
        if (!source) return;
        for (const block of state.tokens) {
          for (const token of block.children ?? []) {
            const href = token.type === 'link_open' ? token.attrGet('href') : null;
            if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) continue;
            const [pathname] = href.split(/(?=[?#])/u, 2);
            if (!pathname) continue;
            const target = resolve(dirname(source), decodeURI(pathname));
            const fromDocs = relative(docsRoot, target).replaceAll('\\', '/');
            if (fromDocs === 'README.md') {
              token.attrSet('href', `/index.md${href.slice(pathname.length)}`);
            } else if (fromDocs.startsWith('../') || !pathname.endsWith('.md')) {
              const repoPath = relative(repoRoot, target).replaceAll('\\', '/');
              if (!repoPath.startsWith('../') && existsSync(target)) {
                token.attrSet(
                  'href',
                  `${repository}/blob/main/${repoPath}${href.slice(pathname.length)}`,
                );
              }
            }
          }
        }
      });
    },
  },
  themeConfig: {
    logo: '/brand-mark.svg',
    search: { provider: 'local' },
    nav: [
      { text: 'Permiscope', link: site },
      { text: 'API reference', link: `${site}api/` },
    ],
    sidebar: [
      {
        text: 'Start',
        items: [
          { text: 'Documentation index', link: '/' },
          { text: 'Getting started', link: '/getting-started' },
          { text: 'Approval-to-evidence starter', link: '/approval-starter' },
          { text: 'Core concepts', link: '/core-concepts' },
          { text: 'Security model', link: '/security-model' },
          { text: 'Limitations', link: '/limitations' },
          { text: 'Positioning', link: '/positioning' },
          { text: 'FAQ', link: '/faq' },
          { text: 'Architecture', link: '/architecture' },
          { text: 'Architecture post', link: '/architecture-post' },
        ],
      },
      {
        text: 'Integrate',
        items: [
          { text: 'Policy engine', link: '/policy-engine' },
          { text: 'Shared policy files', link: '/policy-files' },
          { text: 'Approvals', link: '/approvals-workflow' },
          { text: 'Execution gateway', link: '/execution-gateway' },
          { text: 'Custom executors', link: '/custom-executors' },
          { text: 'Integration guide', link: '/integrations' },
          { text: 'LangChain example', link: '/langchain-example' },
          { text: 'Native hooks', link: '/hooks' },
          { text: 'Live agent smoke test', link: '/live-agent-smoke' },
          { text: 'OpenCode A/B validation', link: '/validation/opencode-ab' },
          { text: 'OpenCode A/B repeat (2026-12)', link: '/validation/opencode-ab-2026-12' },
          { text: 'Shadow mode', link: '/shadow-mode' },
        ],
      },
      {
        text: 'Operate',
        items: [
          { text: 'Audit logging', link: '/audit-logging' },
          { text: 'Hook decision records', link: '/hook-decisions' },
          { text: 'Host coverage matrix', link: '/hook-coverage' },
          { text: 'Dashboard', link: '/dashboard' },
          { text: 'Hosting', link: '/hosting' },
          { text: 'Concurrency model', link: '/concurrency-model' },
          { text: 'End-to-end validation', link: '/e2e' },
          { text: 'Performance', link: '/performance' },
          { text: 'Migration', link: '/migration' },
          { text: 'Release procedure', link: '/releases' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'API reference', link: `${site}api/` },
          { text: 'llms.txt', link: `${site}llms.txt` },
          { text: 'Architecture decisions', link: '/adr/README' },
        ],
      },
      {
        text: 'Contribute',
        items: [
          { text: 'Feedback and support', link: '/feedback' },
          { text: 'Telemetry', link: '/telemetry' },
        ],
      },
      {
        text: 'Launch',
        items: [
          { text: 'Launch post', link: '/launch-post' },
          { text: 'Brand assets', link: '/brand' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: repository }],
  },
});
