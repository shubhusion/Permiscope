import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../../..');
const llmsFiles = ['llms.txt', 'llms-full.txt', 'web/public/llms.txt', 'web/public/llms-full.txt'];

function markdownFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name);
}

function documentationPaths(): string[] {
  const paths = [
    ...markdownFiles(path.join(root, 'docs')).map((name) => `docs/${name}`),
    ...markdownFiles(path.join(root, 'docs', 'validation')).map(
      (name) => `docs/validation/${name}`,
    ),
  ];
  if (fs.existsSync(path.join(root, 'docs', 'adr', 'README.md'))) {
    paths.push('docs/adr/README.md');
  }
  return paths;
}

describe('generated documentation tooling', () => {
  it('writes root and web copies with identical content and LF endings', () => {
    for (const file of llmsFiles) {
      expect(fs.existsSync(path.join(root, file))).toBe(true);
    }
    for (const name of ['llms.txt', 'llms-full.txt']) {
      const rootCopy = fs.readFileSync(path.join(root, name), 'utf8');
      const webCopy = fs.readFileSync(path.join(root, 'web', 'public', name), 'utf8');
      expect(webCopy).toBe(rootCopy);
      expect(rootCopy.includes('\r\n')).toBe(false);
    }
  });

  it('lists every documentation page with an absolute GitHub URL', () => {
    const index = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8');
    const links = new Set(
      [
        ...index.matchAll(/https:\/\/github\.com\/shubhusion\/Permiscope\/blob\/main\/([^)]+)/g),
      ].map((match) => match[1]),
    );
    for (const docPath of documentationPaths()) {
      expect(links.has(docPath)).toBe(true);
    }
    for (const link of links) {
      expect(fs.existsSync(path.join(root, link))).toBe(true);
    }
  });

  it('states that llms.txt is a convention and keeps descriptions plain', () => {
    const index = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8');
    expect(index).toContain('emerging convention, not a standard');
    const entryLines = index.split('\n').filter((line) => line.startsWith('- ['));
    expect(entryLines.length).toBeGreaterThanOrEqual(documentationPaths().length);
    for (const line of entryLines) {
      expect(line).not.toMatch(/\]\([^)]*\)[^\n]*\]\(/);
    }
  });

  it('links every documentation-index page from the VitePress sidebar', () => {
    const index = fs.readFileSync(path.join(root, 'docs', 'README.md'), 'utf8');
    const pages = new Set(
      Array.from(index.matchAll(/\]\(\.\/([^)#?]+\.md)(?:[?#][^)]*)?\)/g), (match) => match[1]),
    );
    expect(pages.size).toBeGreaterThanOrEqual(30);

    const config = fs.readFileSync(path.join(root, 'docs', '.vitepress', 'config.mts'), 'utf8');
    const sidebarLinks = new Set(
      Array.from(config.matchAll(/link:\s*'(\/[^']*)'/g), (match) => match[1]),
    );
    const missing = [...pages]
      .map((page) => `/${page.replace(/\.md$/, '')}`)
      .filter((link) => !sidebarLinks.has(link));

    expect(missing).toEqual([]);
  });

  it('ships a generated API page without local absolute paths', () => {
    const apiIndex = path.join(root, 'web', 'public', 'api', 'index.html');
    expect(fs.existsSync(apiIndex)).toBe(true);
    const html = fs.readFileSync(apiIndex, 'utf8');
    expect(html).toContain('Permiscope');
    expect(html).not.toMatch(/[A-Za-z]:[\\/](Users|Github)[\\/]/);
    expect(html).not.toContain('/home/runner/');
  });
});
