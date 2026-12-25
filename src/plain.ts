import { SECTIONS, safeUrl, type Content, type Media, type Place, type Section } from './content.ts';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const many = (xs: string[], f: (x: string) => string) => xs.filter((x) => x.trim()).map(f).join('');

export const mediaHtml = (m: Media) =>
  /\.(mp4|webm)$/i.test(m.src)
    ? `<video controls muted loop playsinline preload="none" ${m.poster ? `poster="${esc(safeUrl(m.poster))}"` : ''} aria-label="${esc(m.alt)}"><source src="${esc(safeUrl(m.src))}"></video>`
    : `<img src="${esc(/^(blob:|data:image\/)/.test(m.src) ? m.src : safeUrl(m.src))}" alt="${esc(m.alt)}" loading="lazy">`;

export const linksHtml = (p: Place) =>
  p.links.map((l) => `<a href="${esc(safeUrl(l.url))}"${/^http/.test(l.url) ? ' target="_blank" rel="noopener"' : ''}>${esc(l.label)}</a>`).join('');

export const detailsHtml = (p: Place) =>
  many(p.body, (b) => `<p>${esc(b)}</p>`) +
  (p.points.some((x) => x.trim()) ? `<ul>${many(p.points, (b) => `<li>${esc(b)}</li>`)}</ul>` : '') +
  p.media.map(mediaHtml).join('') +
  (p.links.length ? `<p class="links">${linksHtml(p)}</p>` : '');

const entry = (p: Place) =>
  `<article><h3>${esc(p.title)}</h3><p class="meta">${esc(p.meta)}</p><p class="lead">${esc(p.lead)}</p>${detailsHtml(p)}</article>`;

/** The whole site as a readable page. Built into the HTML, so it works without JavaScript. */
export function plainHtml(c: Content): string {
  const { me } = c;
  const order: Section[] = ['work', 'project', 'opensource', 'study', 'skills', 'contact'];
  return (
    `<header><h1>${esc(me.first)} ${esc(me.last)}</h1><p class="lead">${esc(me.role)}. ${esc(me.intro)}</p>` +
    `<p class="links"><a href="mailto:${esc(me.email)}">${esc(me.email)}</a><a href="${esc(safeUrl(me.linkedin))}">LinkedIn</a><a href="${esc(safeUrl(me.github))}">GitHub</a></p>` +
    `<p class="status">${esc(me.status)}</p><p class="story">${esc(me.nameStory)}</p></header>` +
    order
      .map((s) => {
        const list = c.places.filter((p) => p.section === s && !p.hidden);
        return list.length ? `<section aria-labelledby="s-${s}"><h2 id="s-${s}">${SECTIONS[s]}</h2>${list.map(entry).join('')}</section>` : '';
      })
      .join('')
  );
}
