/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ANALYTICS_URL?: string;
}

declare module 'virtual:permiscope-snippets' {
  import type { SnippetKey } from './src/snippets';

  export const snippets: Record<SnippetKey, { raw: string; html: string }>;
}
