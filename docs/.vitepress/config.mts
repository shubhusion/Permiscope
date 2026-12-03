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
      { text: 'Start', items: [{ text: 'Core concepts', link: '/core-concepts' }] },
      { text: 'Install', items: [{ text: 'Getting started', link: '/getting-started' }] },
      { text: 'Hosts', items: [{ text: 'Native hooks', link: '/hooks' }] },
      {
        text: 'Policies',
        items: [
          { text: 'Policy engine', link: '/policy-engine' },
          { text: 'Shared policy files', link: '/policy-files' },
          { text: 'Approvals', link: '/approvals-workflow' },
        ],
      },
      {
        text: 'Integrations',
        items: [
          { text: 'Integration guide', link: '/integrations' },
          { text: 'LangChain example', link: '/langchain-example' },
        ],
      },
      {
        text: 'Evidence',
        items: [
          { text: 'Audit logging', link: '/audit-logging' },
          { text: 'Hook decision records', link: '/hook-decisions' },
        ],
      },
      {
        text: 'Operate',
        items: [
          { text: 'Dashboard', link: '/dashboard' },
          { text: 'Hosting', link: '/hosting' },
          { text: 'Migration', link: '/migration' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Architecture decisions', link: '/adr/README' },
          { text: 'Security model', link: '/security-model' },
          { text: 'Limitations', link: '/limitations' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: repository }],
  },
});
