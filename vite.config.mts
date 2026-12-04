import { defineConfig, type Plugin } from 'vite';
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import json from 'shiki/langs/json.mjs';
import python from 'shiki/langs/python.mjs';
import typescript from 'shiki/langs/typescript.mjs';
import githubDark from 'shiki/themes/github-dark-default.mjs';
import githubLight from 'shiki/themes/github-light-default.mjs';
import { SNIPPETS, SNIPPET_LANGS, type SnippetKey } from './web/src/snippets';

/**
 * Highlights our own static snippets at build time. Shiki stays a devDependency,
 * so no highlighter runtime is shipped to the browser.
 */
function highlightSnippets(): Plugin {
  const virtualId = 'virtual:permiscope-snippets';
  const resolvedId = `\0${virtualId}`;

  return {
    name: 'permiscope-snippets',
    resolveId(id) {
      if (id === virtualId) return resolvedId;
    },
    async load(id) {
      if (id !== resolvedId) return null;

      const highlighter = await createHighlighterCore({
        themes: [githubLight, githubDark],
        langs: [typescript, python, bash, json],
        engine: createJavaScriptRegexEngine(),
      });

      const snippets = Object.fromEntries(
        (Object.keys(SNIPPETS) as SnippetKey[]).map((key) => [
          key,
          {
            raw: SNIPPETS[key],
            html: highlighter.codeToHtml(SNIPPETS[key], {
              lang: SNIPPET_LANGS[key],
              themes: { light: 'github-light-default', dark: 'github-dark-default' },
            }),
          },
        ]),
      );
      return `export const snippets = ${JSON.stringify(snippets)};`;
    },
  };
}

export default defineConfig({
  root: 'web',
  base: process.env.VITE_BASE ?? '/',
  esbuild: { jsx: 'automatic' },
  plugins: [highlightSnippets()],
  build: {
    outDir: '../dist/web',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
