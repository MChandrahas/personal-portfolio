// Publishing is one commit to the site's own repository. Vercel then rebuilds the site.
import type { Content } from '../content.ts';
export const REPO = 'MChandrahas/personal-portfolio', FILE = 'content/content.json';
export type Request = (path: string, init?: { method?: string; body?: unknown }) => Promise<any>;
export type Upload = { path: string; base64: string };
export type Version = { sha: string; message: string; date: string };

export class GitHubError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export const withToken = (token: string): Request => async (path, init = {}) => {
  let r: Response;
  try {
    r = await fetch(`https://api.github.com${path}`, { method: init.method ?? 'GET', cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }, body: init.body ? JSON.stringify(init.body) : undefined });
  } catch { throw new GitHubError(0, 'Couldn’t reach GitHub. Check your internet connection and try again.'); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const why = r.status === 401 ? 'GitHub didn’t accept the key. It may have expired. Make a new one and sign in again.'
    : r.status === 403 || r.status === 404 ? 'This key isn’t allowed to do that. Make a new one for personal-portfolio with “Contents: Read and write”.'
    : r.status === 409 || r.status === 422 ? 'The site changed while you were publishing. Try again.' : `GitHub had a problem (${r.status}). Try again in a minute.`;
  throw new GitHubError(r.status, why);
};
const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

export async function load(req: Request, ref = 'main'): Promise<{ content: Content; sha: string }> {
  const f = await req(`/repos/${REPO}/contents/${FILE}?ref=${encodeURIComponent(ref)}`);
  return { content: JSON.parse(decode(f.content)), sha: f.sha };
}
export async function versions(req: Request, branch = 'main'): Promise<Version[]> {
  const list = await req(`/repos/${REPO}/commits?sha=${branch}&path=${encodeURIComponent(FILE)}&per_page=20`);
  return list.map((c: any) => ({ sha: c.sha, message: c.commit.message.split('\n')[0], date: c.commit.committer.date }));
}
/** Commits the content and new pictures together. Stops if someone else published since `base` was loaded. */
export async function publish(req: Request, content: Content, uploads: Upload[], base: string, message: string, branch = 'main'): Promise<string> {
  const head = (await req(`/repos/${REPO}/git/ref/heads/${branch}`)).object.sha, now = await req(`/repos/${REPO}/contents/${FILE}?ref=${head}`);
  if (now.sha !== base) throw new GitHubError(409, 'The site was changed somewhere else since you opened the portal. Copy anything you need, then choose “Start again from the live site”.');
  const parent = await req(`/repos/${REPO}/git/commits/${head}`), files = [];
  for (const u of uploads) files.push({ path: u.path, mode: '100644', type: 'blob', sha: (await req(`/repos/${REPO}/git/blobs`, { method: 'POST', body: { content: u.base64, encoding: 'base64' } })).sha });
  files.push({ path: FILE, mode: '100644', type: 'blob', content: `${JSON.stringify(content, null, 2)}\n` });
  const tree = await req(`/repos/${REPO}/git/trees`, { method: 'POST', body: { base_tree: parent.tree.sha, tree: files } });
  const commit = await req(`/repos/${REPO}/git/commits`, { method: 'POST', body: { message, tree: tree.sha, parents: [head] } });
  await req(`/repos/${REPO}/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
  return (await req(`/repos/${REPO}/contents/${FILE}?ref=${commit.sha}`)).sha;
}
/** Drops blank lines and stray spaces left over from typing. */
export function tidy(c: Content): Content {
  const lines = (a: string[]) => a.map((x) => x.trim()).filter(Boolean);
  return { ...c, quips: Object.fromEntries(Object.entries(c.quips).map(([k, v]) => [k, lines(v)])), places: c.places.map((p) => ({ ...p, title: p.title.trim(), sign: p.sign.trim(), lead: p.lead.trim(), body: lines(p.body), points: lines(p.points), tags: lines(p.tags), links: p.links.map((l) => ({ label: l.label.trim() || l.url.trim(), url: l.url.trim() })) })) };
}
/** What changed, in plain words. It becomes the commit message. */
export function changes(a: Content, b: Content): string[] {
  const out: string[] = [], same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y), old = new Map(a.places.map((p) => [p.id, p])), name = (p: { title: string; sign: string }) => p.title || p.sign || 'a place';
  if (!same(a.me, b.me) || !same(a.site, b.site)) out.push('About you');
  for (const p of b.places) { const o = old.get(p.id); if (!o) out.push(`Added ${name(p)}`); else if (!same(o, p)) out.push(`Changed ${name(p)}`); }
  for (const p of a.places) if (!b.places.some((x) => x.id === p.id)) out.push(`Removed ${name(p)}`);
  if (!out.some((x) => /^(Added|Removed)/.test(x)) && !same(a.places.map((p) => p.id), b.places.map((p) => p.id))) out.push('Changed the order of places');
  if (!same(a.inks, b.inks)) out.push('Changed colours'); if (!same(a.quips, b.quips)) out.push('Changed what the moon says');
  return out;
}
