import * as fs from 'fs';
import * as path from 'path';

const webDir = path.resolve(__dirname, '../../../dist/web');
const indexPath = path.join(webDir, 'index.html');
const describeBuilt = fs.existsSync(indexPath) ? describe : describe.skip;

describeBuilt('built web assets', () => {
  test('index references assets that exist', () => {
    const html = fs.readFileSync(indexPath, 'utf-8');
    const js = html.match(/(?:\.\/|\/)assets\/[^"']+\.js/);
    const css = html.match(/(?:\.\/|\/)assets\/[^"']+\.css/);

    expect(js).not.toBeNull();
    expect(css).not.toBeNull();
    const localPath = (value: string) => value.replace(/^\.\//, '').replace(/^\//, '');
    expect(fs.existsSync(path.join(webDir, localPath(js![0])))).toBe(true);
    expect(fs.existsSync(path.join(webDir, localPath(css![0])))).toBe(true);
  });

  test('the demo fixture is included in the build', () => {
    expect(fs.existsSync(path.join(webDir, 'fixtures/demo.json'))).toBe(true);
  });

  test('the console is a separate lazy chunk', () => {
    const assetsDir = path.join(webDir, 'assets');
    const bundles = fs.readdirSync(assetsDir).filter((name) => name.endsWith('.js'));
    expect(bundles.length).toBeGreaterThanOrEqual(2);

    const consoleChunk = bundles.find((name) =>
      fs.readFileSync(path.join(assetsDir, name), 'utf8').includes('MEDIATED AGENCY'),
    );
    expect(consoleChunk).toBeDefined();
    expect(consoleChunk).not.toBe(bundles.find((name) => name.startsWith('index-')));
  });

  test('no highlighter runtime is shipped to the browser', () => {
    const assetsDir = path.join(webDir, 'assets');
    const bundles = fs.readdirSync(assetsDir).filter((name) => name.endsWith('.js'));
    const content = bundles
      .map((name) => fs.readFileSync(path.join(assetsDir, name), 'utf-8'))
      .join('');
    expect(content).not.toContain('createHighlighterCore');
    expect(content).not.toContain('createJavaScriptRegexEngine');
  });

  test('the built bundle contains the landing page', () => {
    const assetsDir = path.join(webDir, 'assets');
    const bundles = fs.readdirSync(assetsDir).filter((name) => name.endsWith('.js'));
    const content = bundles
      .map((name) => fs.readFileSync(path.join(assetsDir, name), 'utf-8'))
      .join('');
    expect(content).toContain('Decide what your AI agent can do.');
    expect(content).toContain('install command');
    expect(content).toContain('Copy demo command');
    expect(content).toContain('STAR ON GITHUB');
    expect(content).toContain('agent setup prompt');
    expect(content).toContain('beforeShellExecution');
    expect(content).toContain('failClosed');
    expect(content).toContain('pnpm add permiscope@latest');
    expect(content).toContain('Try the demo');
    expect(content).toContain('Four native integrations');
    expect(content).toContain('.opencode/');
    expect(content).toContain('Works with the agent you already use');
    expect(content).toContain('permiscope hook codex');
    expect(content).not.toContain('permiscope@2.1.0');
  });
});
