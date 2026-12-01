import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'Permiscope',
  description: 'Governed side effects for cooperative agents — policy, human approval, and signed evidence.',
  lang: 'en-US',
  lastUpdated: true,
  cleanUrls: true,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['link', { rel: 'alternate', type: 'application/rss+xml', href: '/feed.xml', title: 'Permiscope RSS Feed' }],
    ['link', { rel: 'alternate', type: 'application/atom+xml', href: '/atom.xml', title: 'Permiscope Atom Feed' }],
    ['meta', { name: 'viewport', content: 'width=device-width, initial-scale=1.0' }],
    ['meta', { name: 'theme-color', content: '#070b0d' }],
  ],
  themeConfig: {
    nav: [
      { text: 'Start', link: '/start/' },
      { text: 'Install', link: '/install/' },
      { text: 'Hosts', link: '/hosts/' },
      { text: 'Policies', link: '/policies/' },
      { text: 'Integrations', link: '/integrations/' },
      { text: 'Evidence', link: '/evidence/' },
      { text: 'Operate', link: '/operate/' },
      { text: 'Reference', link: '/reference/' },
      { text: 'API', link: '/api/' },
    ],
    sidebar: {
      '/start/': [{ text: 'Start', link: '/start/' }],
      '/install/': [{ text: 'Install', link: '/install/' }],
      '/hosts/': [{ text: 'Hosts', link: '/hosts/' }],
      '/policies/': [{ text: 'Policies', link: '/policies/' }],
      '/integrations/': [{ text: 'Integrations', link: '/integrations/' }],
      '/evidence/': [{ text: 'Evidence', link: '/evidence/' }],
      '/operate/': [{ text: 'Operate', link: '/operate/' }],
      '/reference/': [{ text: 'Reference', link: '/reference/' }],
    },
    search: {
      provider: 'local',
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/shubhusion/Permiscope' },
      { icon: 'npm', link: 'https://www.npmjs.com/package/permiscope' },
    ],
  },
  ignoreDeadLinks: ['.*'],
})