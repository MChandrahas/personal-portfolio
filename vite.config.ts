import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { problems, type Content } from './src/content.ts';
import { esc, plainHtml } from './src/plain.ts';

/** Prints the content into the HTML, so it's readable by search engines and without JavaScript. */
const prerender = (): Plugin => ({
  name: 'prerender',
  // The portal reads the published content from here, and watches it to see when a new version is live.
  configureServer: (s) => { s.middlewares.use('/content.json', (_, res) => { res.setHeader('Content-Type', 'application/json'); res.end(readFileSync('content/content.json')); }); },
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'content.json', source: readFileSync('content/content.json') }); },
  transformIndexHtml: {
    order: 'pre',
    handler(html, { filename }) {
      if (filename.replaceAll('\\', '/').endsWith('/admin/index.html')) return html;
      const c: Content = JSON.parse(readFileSync('content/content.json', 'utf8')), bad = problems(c);
      if (bad.length) throw new Error(`content/content.json has problems:\n${bad.join('\n')}`);
      const { site, me } = c, url = site.url.replace(/\/$/, '');
      const person = { '@context': 'https://schema.org', '@type': 'Person', name: `${me.first} ${me.last}`, jobTitle: me.role, url, sameAs: [me.github, me.linkedin] };
      const head = `<title>${esc(site.title)}</title><meta name="description" content="${esc(site.description)}"><link rel="canonical" href="${esc(url)}/"><meta property="og:type" content="website"><meta property="og:title" content="${esc(site.title)}"><meta property="og:description" content="${esc(site.description)}"><meta property="og:url" content="${esc(url)}/"><meta property="og:image" content="${esc(url)}/og.jpg"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="${c.inks.festival.sky}"><script type="application/ld+json">${JSON.stringify(person).replace(/</g, '\\u003c')}</script>`;
      return html.replace('<!--head-->', () => head).replace('<!--plain-->', () => plainHtml(c));
    },
  },
});

export default defineConfig({
  plugins: [react(), prerender()],
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'admin/index.html'] } },
});
