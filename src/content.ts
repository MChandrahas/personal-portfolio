export const KINDS = {
  lanterns: 'Lanterns that hold elections',
  horn: 'Listening horn',
  printer: 'Receipt printer',
  library: 'Books and red thread',
  shelf: 'Shelf for stray files',
  quake: 'Tremor recorder',
  lighthouse: 'Lighthouse',
  table: 'Hungry hares at a table',
  bell: 'Bell that must ring',
  flags: 'Planted flags',
  balloon: 'Hot-air balloon',
  postbox: 'Postbox',
  teapot: 'Giant teapot',
  cactus: 'Singing cactus',
} as const;
export type Kind = keyof typeof KINDS;

export const SECTIONS = {
  project: 'Projects',
  work: 'Work',
  opensource: 'Open source',
  study: 'Study',
  skills: 'Skills',
  contact: 'Contact',
} as const;
export type Section = keyof typeof SECTIONS;

export type Inks = { sky: string; moon: string; shade: string; ink: string; accent: string };
export type Link = { label: string; url: string };
export type Media = { src: string; alt: string; poster?: string };
export type Place = {
  id: string; kind: Kind; section: Section; sign: string; title: string; meta: string; lead: string;
  body: string[]; points: string[]; tags: string[]; links: Link[]; media: Media[];
  inks: string; lon: number; lat: number; hidden?: boolean;
};
export type Content = {
  site: { title: string; description: string; url: string };
  me: { first: string; last: string; role: string; intro: string; nameStory: string; status: string; email: string; github: string; linkedin: string };
  quips: Record<string, string[]>;
  inks: Record<string, Inks>;
  places: Place[];
};

/** Only links that can't run code. */
export const safeUrl = (u: string) => (/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(u.trim()) ? u.trim() : '#');

/** Problems that would break the site, in words the portal can show. */
export function problems(c: Content): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  if (!c?.me?.first?.trim()) out.push('Your first name is empty.');
  if (!c?.inks?.festival) out.push('The home colours are missing.');
  for (const [name, set] of Object.entries(c?.inks ?? {}))
    for (const [k, v] of Object.entries(set)) if (!/^#[0-9a-f]{6}$/i.test(v)) out.push(`Colour "${k}" in "${name}" isn't a colour.`);
  for (const p of c?.places ?? []) {
    const n = p.title || p.sign || p.id || 'A place';
    if (!/^[a-z0-9-]+$/.test(p.id)) out.push(`"${n}" needs a web address made of small letters, numbers and dashes.`);
    if (p.id === 'plain') out.push('The web address "plain" is taken by the plain version.');
    if (ids.has(p.id)) out.push(`Two places share the web address "${p.id}".`);
    ids.add(p.id);
    if (!p.title.trim()) out.push(`The place "${p.sign || p.id}" has no title.`);
    if (!(p.kind in KINDS)) out.push(`"${n}" has an unknown object.`);
    if (!(p.section in SECTIONS)) out.push(`"${n}" has an unknown section.`);
    if (!c.inks[p.inks]) out.push(`"${n}" uses colours that no longer exist.`);
    if (!Number.isFinite(p.lon) || !Number.isFinite(p.lat)) out.push(`"${n}" has no position on the moon.`);
    for (const l of p.links) if (safeUrl(l.url) === '#') out.push(`The link "${l.label || l.url}" in "${n}" should start with https:// or mailto:.`);
    for (const m of p.media) if (!m.alt.trim()) out.push(`A picture in "${n}" has no description.`);
  }
  return out;
}
