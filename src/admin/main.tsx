import '@fontsource/shrikhand/400.css';
import '@fontsource-variable/anek-latin/wdth.css';
import './admin.css';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { KINDS, problems, SECTIONS, type Content, type Inks, type Kind, type Media, type Place, type Section } from '../content';
import { changes, load, publish, REPO, tidy, versions, withToken, type Upload, type Version } from './github';

const KEY = 'portal-key', DRAFT = 'portal-draft';
const TOKEN_URL = `https://github.com/settings/personal-access-tokens/new?name=Moon+portal&description=${encodeURIComponent('Lets the portfolio portal publish changes. Only needs the personal-portfolio repository.')}&target_name=${REPO.split('/')[0]}&expires_in=365&contents=write`;
type Uploads = Record<string, string>; // "/media/x.webp" -> data URL
type Saved = { content: Content; base: Content; sha: string; uploads: Uploads };
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'place';

// ---- form pieces
const Field = ({ label, help, children }: { label: string; help?: string; children: ReactNode }) => <label className="field"><b>{label}</b>{help && <small>{help}</small>}{children}</label>;
const Text = ({ label, help, value, set, type = 'text' }: { label: string; help?: string; value: string; set: (v: string) => void; type?: string }) => <Field label={label} help={help}><input type={type} value={value} onChange={(e) => set(e.target.value)} /></Field>;
const Area = ({ label, help, value, set, rows = 3 }: { label: string; help?: string; value: string; set: (v: string) => void; rows?: number }) => <Field label={label} help={help}><textarea rows={rows} value={value} onChange={(e) => set(e.target.value)} /></Field>;
const Pick = ({ label, help, value, set, options }: { label: string; help?: string; value: string; set: (v: string) => void; options: Record<string, string> }) => <Field label={label} help={help}><select value={value} onChange={(e) => set(e.target.value)}>{Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>;
const Swatch = ({ inks }: { inks?: Inks }) => <span className="swatch" aria-hidden="true">{inks && (['sky', 'moon', 'shade', 'accent', 'ink'] as const).map((k) => <i key={k} style={{ background: inks[k] }} />)}</span>;

/** The moon laid flat. Drag the big dot to move the place. */
function MoonMap({ places, id, move }: { places: Place[]; id: string; move: (lon: number, lat: number) => void }) {
  const box = useRef<SVGSVGElement>(null), here = places.find((p) => p.id === id)!;
  const drag = (e: PointerEvent) => { if (!(e.buttons & 1)) return; const r = box.current!.getBoundingClientRect(), c = (v: number, m: number) => Math.round(Math.max(-m, Math.min(m, v))); move(c(((e.clientX - r.left) / r.width) * 360 - 180, 180), c(90 - ((e.clientY - r.top) / r.height) * 180, 85)); };
  return <svg ref={box} className="map" viewBox="-180 -90 360 180" role="img" aria-label="Map of the moon" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={drag}>
    <rect x="-180" y="-90" width="360" height="180" className="ground" /><g className="face"><circle cx="-19.5" cy="-14" r="8" /><circle cx="19.5" cy="-14" r="8" /><path d="M-26 19q26 17 52 0" /><circle cx="0" cy="2" r="5" /></g>
    {places.filter((p) => p.id !== id).map((p) => <circle key={p.id} cx={p.lon} cy={-p.lat} r="4" className="other"><title>{p.title}</title></circle>)}<circle cx={here.lon} cy={-here.lat} r="8" className="me" />
  </svg>;
}

async function shrink(file: File): Promise<{ data: string; ext: string }> {
  const asUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  if (file.type === 'video/mp4') { if (file.size > 10e6) throw new Error('That video is over 10 MB. Trim or compress it first.'); return { data: await asUrl(file), ext: 'mp4' }; }
  let bmp: ImageBitmap; try { bmp = await createImageBitmap(file); } catch { throw new Error('That file isn’t a picture I can read. Use a JPG, PNG, WebP or MP4.'); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.86)); if (!blob) throw new Error('Your browser couldn’t convert that picture.'); return { data: await asUrl(blob), ext: blob.type === 'image/webp' ? 'webp' : 'png' };
}

function PlaceEditor({ c, p, set, remove, duplicate, uploads, addUpload, rename }: { c: Content; p: Place; set: (f: (p: Place) => Place, tag: string) => void; remove: () => void; duplicate: () => void; uploads: Uploads; addUpload: (path: string, data: string) => void; rename: (id: string) => void }) {
  const [err, setErr] = useState(''), up = <K extends keyof Place>(k: K) => (v: Place[K]) => set((x) => ({ ...x, [k]: v }), `${p.id}.${k}`);
  const row = <T,>(k: 'links' | 'media', i: number, v: T | null) => set((x) => ({ ...x, [k]: v === null ? (x[k] as unknown[]).filter((_, n) => n !== i) : (x[k] as unknown[]).map((o, n) => (n === i ? v : o)) }), `${p.id}.${k}.${i}`);
  const add = async (files: FileList | null) => { setErr(''); for (const f of files ?? []) try { const { data, ext } = await shrink(f), path = `/media/${slug(f.name.replace(/\.\w+$/, ''))}-${Date.now().toString(36)}.${ext}`; addUpload(path, data); set((x) => ({ ...x, media: [...x.media, { src: path, alt: '' }] }), `${p.id}.add`); } catch (e) { setErr((e as Error).message); } };
  return <>
    <header className="top"><h2>{p.title || 'New place'}</h2><div className="acts"><label className="check"><input type="checkbox" checked={!p.hidden} onChange={(e) => up('hidden')(!e.target.checked || undefined)} />Show on the site</label><button onClick={duplicate}>Duplicate</button><button onClick={remove}>Delete</button></div></header>
    <fieldset><legend>Words</legend>
      <Text label="Title" value={p.title} set={up('title')} />
      <Text label="Name of the place" help="The sign above it on the moon." value={p.sign} set={up('sign')} />
      <Text label="Small print" help="Tools used, or where and when." value={p.meta} set={up('meta')} />
      <Area label="In one sentence" rows={2} value={p.lead} set={up('lead')} />
      <Area label="Story" help="Leave an empty line between paragraphs." rows={6} value={p.body.join('\n\n')} set={(v) => up('body')(v ? v.split('\n\n') : [])} />
      <Area label="Points" help="One on each line." rows={6} value={p.points.join('\n')} set={(v) => up('points')(v ? v.split('\n') : [])} />
      <Text label="Tags" help="Separate them with commas." value={p.tags.join(',')} set={(v) => up('tags')(v ? v.split(',') : [])} />
    </fieldset>
    <fieldset><legend>Links</legend>
      {p.links.map((l, i) => <div className="row" key={i}><Text label="Button text" value={l.label} set={(v) => row('links', i, { ...l, label: v })} /><Text label="Address" value={l.url} set={(v) => row('links', i, { ...l, url: v })} /><button onClick={() => row('links', i, null)} aria-label={`Remove link ${l.label}`}>Remove</button></div>)}
      <button onClick={() => up('links')([...p.links, { label: '', url: 'https://' }])}>Add a link</button>
    </fieldset>
    <fieldset><legend>Pictures and video</legend>
      {p.media.map((m: Media, i) => <div className="row pic" key={m.src}>{/\.mp4$/.test(m.src) ? <video src={uploads[m.src] ?? m.src} muted /> : <img src={uploads[m.src] ?? m.src} alt="" />}<Area label="Describe it" help="Read aloud to people who can’t see it." rows={2} value={m.alt} set={(v) => row('media', i, { ...m, alt: v })} /><button onClick={() => row('media', i, null)}>Remove</button></div>)}
      <label className="file">Add a picture or MP4<input type="file" accept="image/*,video/mp4" multiple onChange={(e) => { void add(e.target.files); e.target.value = ''; }} /></label>{err && <p className="bad" role="alert">{err}</p>}
    </fieldset>
    <fieldset><legend>On the moon</legend>
      <MoonMap places={c.places} id={p.id} move={(lon, lat) => set((x) => ({ ...x, lon, lat }), `${p.id}.move`)} /><small>Drag the big dot to move this place. The middle of the map is the moon’s face.</small>
      <div className="two"><Pick label="What stands there" value={p.kind} set={(v) => up('kind')(v as Kind)} options={KINDS} /><Pick label="Colours" value={p.inks} set={up('inks')} options={Object.fromEntries(Object.keys(c.inks).map((k) => [k, k[0].toUpperCase() + k.slice(1)]))} /></div><Swatch inks={c.inks[p.inks]} />
      <div className="two"><Pick label="Section" help="Groups it in the list and the plain version." value={p.section} set={(v) => up('section')(v as Section)} options={SECTIONS} /><Field label="Web address" help={`yoursite/#${p.id}`}><input defaultValue={p.id} key={p.id} onBlur={(e) => { const v = slug(e.target.value); e.target.value = v; if (v !== p.id) rename(v); }} /></Field></div>
    </fieldset>
  </>;
}

const QUIPS: Record<string, string> = { wake: 'While being tickled awake', laugh: 'Laughing out loud', land: 'When the hare first lands', idle: 'When nothing is happening', nose: 'Stepping on the nose', eye: 'Stepping on an eye', mouth: 'Near the mouth', burp: 'After swallowing the hare', dark: 'On the dark side', stray: 'Finding a lost file', allStrays: 'When every file is home' };

function SignIn({ done, close }: { done: (t: string, keep: boolean) => Promise<void>; close: () => void }) {
  const [t, setT] = useState(''), [keep, setKeep] = useState(true), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return <form className="sign" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await done(t.trim(), keep); } catch (x) { setErr((x as Error).message); } setBusy(false); }}>
    <h2>Sign in to publish</h2><p>Your site lives in your GitHub account, so the portal needs a key from GitHub. You only do this once a year.</p>
    <ol><li><a href={TOKEN_URL} target="_blank" rel="noopener">Open GitHub’s key page</a>. The name, expiry and permission are already filled in.</li><li>Under “Repository access”, choose “Only select repositories”, then pick <b>personal-portfolio</b>.</li><li>Press “Generate token”, copy it, and paste it here.</li></ol>
    <Field label="Your key"><input type="password" autoComplete="off" value={t} onChange={(e) => setT(e.target.value)} placeholder="github_pat_..." /></Field>
    <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Remember it on this computer</label>
    <small>The key stays in this browser and is only ever sent to GitHub. Don’t tick “remember” on a shared computer.</small>{err && <p className="bad" role="alert">{err}</p>}
    <div className="acts"><button className="go" disabled={!t.trim() || busy}>{busy ? 'Checking...' : 'Sign in'}</button><button type="button" onClick={close}>Not now</button></div>
  </form>;
}

function App() {
  const [draft, setDraft] = useState<Content | null>(null), [base, setBase] = useState<Content | null>(null), [sha, setSha] = useState(''), [uploads, setUploads] = useState<Uploads>({});
  const [tab, setTab] = useState('you'), [key, setKey] = useState(() => sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? ''), [signing, setSigning] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [busy, setBusy] = useState(false), [past, setPast] = useState<Version[] | null>(null), [full, setFull] = useState(false);
  const undo = useRef<Content[]>([]), last = useRef({ tag: '', at: 0 }), frame = useRef<HTMLIFrameElement>(null), [live, setLive] = useState(false), [, bump] = useState(0);

  const fresh = useCallback(async (token: string) => {
    if (token) { const r = await load(withToken(token)); setBase(r.content); setDraft(r.content); setSha(r.sha); }
    else { const c: Content = await (await fetch('/content.json', { cache: 'no-store' })).json(); setBase(c); setDraft(c); setSha(''); }
    setUploads({}); undo.current = []; localStorage.removeItem(DRAFT);
  }, []);
  useEffect(() => {
    const s = read<Saved>(DRAFT); if (s?.content && s.base && !(key && !s.sha)) { setDraft(s.content); setBase(s.base); setSha(s.sha); setUploads(s.uploads ?? {}); setNote({ text: 'Picked up where you left off. These changes aren’t published yet.' }); return; }
    fresh(key).catch((e) => { setNote({ text: (e as Error).message, bad: true }); fresh('').catch(() => setNote({ text: 'Couldn’t load the site’s content. Reload the page.', bad: true })); });
  }, []); // eslint-disable-line
  const diff = useMemo(() => (draft && base ? changes(base, tidy(draft)) : []), [draft, base]), wrong = useMemo(() => (draft ? problems(tidy(draft)) : []), [draft]);
  useEffect(() => { if (!draft || !base) return; const t = setTimeout(() => { if (!diff.length) return localStorage.removeItem(DRAFT); try { localStorage.setItem(DRAFT, JSON.stringify({ content: draft, base, sha, uploads })); } catch { setNote({ text: 'Your new pictures are too big to keep as a draft here. Publish before you close this tab.', bad: true }); } }, 500); return () => clearTimeout(t); }, [draft, base, sha, uploads, diff]);

  // The preview is the real site, fed with the draft.
  useEffect(() => { const f = (e: MessageEvent) => { if (e.origin === location.origin && e.source === frame.current?.contentWindow && e.data?.ready) setLive(true); }; addEventListener('message', f); return () => removeEventListener('message', f); }, []);
  const send = (m: object) => frame.current?.contentWindow?.postMessage(m, location.origin);
  useEffect(() => { if (!live || !draft || problems(tidy(draft)).some((x) => /colour|position|object|address/i.test(x))) return; const t = setTimeout(() => send({ content: { ...draft, places: draft.places.map((p) => ({ ...p, media: p.media.map((m) => ({ ...m, src: uploads[m.src] ?? m.src })) })) } }), 350); return () => clearTimeout(t); }, [live, draft, uploads]);
  useEffect(() => { if (live) send({ show: draft?.places.some((p) => p.id === tab && !p.hidden) ? tab : '', cover: tab === 'you' }); }, [live, tab]); // eslint-disable-line

  const edit = (f: (c: Content) => Content, tag: string) => { if (!draft) return; const now = Date.now(); if (tag !== last.current.tag || now - last.current.at > 900) { undo.current.push(draft); if (undo.current.length > 80) undo.current.shift(); } last.current = { tag, at: now }; setDraft(f(draft)); };
  const back = () => { const c = undo.current.pop(); if (c) { last.current.tag = ''; setDraft(c); if (!c.places.some((p) => p.id === tab) && !['you', 'moon', 'colours', 'history'].includes(tab)) setTab('you'); } bump((n) => n + 1); };
  if (!draft || !base) return <main className="wait"><p>{note?.text ?? 'Waking the moon...'}</p></main>;

  const place = draft.places.find((p) => p.id === tab), setPlace = (id: string, f: (p: Place) => Place, tag: string) => edit((c) => ({ ...c, places: c.places.map((p) => (p.id === id ? f(p) : p)) }), tag);
  const unique = (s: string, but = '') => { let id = s, n = 2; while (id === 'plain' || draft.places.some((p) => p.id === id && p.id !== but)) id = `${s}-${n++}`; return id; };
  const gap = () => { // the emptiest spot away from the face
    let best = [90, 0], far = -1; const v = (a: number, b: number) => [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)], r = Math.PI / 180, all = [...draft.places.map((p) => v(p.lon * r, p.lat * r)), v(0, -5 * r)];
    for (let lon = -180; lon < 180; lon += 10) for (let lat = -70; lat <= 70; lat += 10) { const a = v(lon * r, lat * r), d = Math.min(...all.map((b, i) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) - (i === all.length - 1 ? 0.6 : 0))); if (d > far) { far = d; best = [lon, lat]; } } return best; };
  const addPlace = (from?: Place) => { const [lon, lat] = gap(), id = unique(from ? from.id : 'new-place'); const p: Place = { ...(from ?? { kind: 'teapot', section: 'project', sign: 'A New Place', title: 'New project', meta: '', lead: '', body: [], points: [], tags: [], links: [], media: [], inks: 'limeade' }), id, lon, lat } as Place; edit((c) => ({ ...c, places: [...c.places, p] }), `add${id}`); setTab(id); };
  const shift = (i: number, by: number) => edit((c) => { const a = [...c.places], [x] = a.splice(i, 1); a.splice(i + by, 0, x); return { ...c, places: a }; }, `order${Date.now()}`);
  const me = (k: keyof Content['me']) => (v: string) => edit((c) => ({ ...c, me: { ...c.me, [k]: v } }), `me.${k}`), site = (k: keyof Content['site']) => (v: string) => edit((c) => ({ ...c, site: { ...c.site, [k]: v } }), `site.${k}`);

  const signIn = async (t: string, keep: boolean) => {
    const r = await load(withToken(t)); sessionStorage.setItem(KEY, t); if (keep) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); setKey(t); setSigning(false);
    const mine = diff.length > 0; setBase(r.content); setSha(r.sha); if (!mine) setDraft(r.content); setNote({ text: mine ? 'Signed in. Your changes are still here, ready to publish.' : 'Signed in.' });
  };
  const signOut = () => { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); setKey(''); setNote({ text: 'Signed out. The key is gone from this browser.' }); };
  const go = async () => {
    if (!key) return setSigning(true); if (wrong.length || busy) return; setBusy(true); setNote({ text: 'Publishing...' });
    try {
      const next = tidy(draft), text = JSON.stringify(next), used: Upload[] = Object.entries(uploads).filter(([k]) => text.includes(k)).map(([k, d]) => ({ path: `public${k}`, base64: d.slice(d.indexOf(',') + 1) }));
      const s = await publish(withToken(key), next, used, sha, `Portal: ${diff.join(', ')}`.slice(0, 200)); setSha(s); setBase(next); setDraft(next); undo.current = []; setPast(null); localStorage.removeItem(DRAFT); setNote({ text: 'Published. The live site is rebuilding, which usually takes about a minute.' });
      // Watch the live site until the new version shows up.
      if (location.hostname !== 'localhost') for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 6000)); try { if (JSON.stringify(await (await fetch(`/content.json?${Date.now()}`, { cache: 'no-store' })).json()) === text) { setNote({ text: 'Your changes are live.' }); setUploads({}); break; } } catch { /* still building */ } if (i === 39) setNote({ text: 'Published, but the live site hasn’t updated after 4 minutes. Check the latest build on Vercel.', bad: true }); }
    } catch (e) { setNote({ text: (e as Error).message, bad: true }); } finally { setBusy(false); }
  };
  const openHistory = async () => { setTab('history'); if (!key || past) return; try { setPast(await versions(withToken(key))); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } };

  return <div className={`app${full ? ' full' : ''}`}>
    <header className="bar"><h1>Moon portal</h1><p role="status" className={note?.bad ? 'bad' : ''}>{note?.text}</p>
      <button onClick={back} disabled={!undo.current.length}>Undo</button><button className="see" onClick={() => setFull(!full)}>{full ? 'Back to editing' : 'Preview'}</button>
      {key ? <button onClick={signOut}>Sign out</button> : <button onClick={() => setSigning(true)}>Sign in</button>}
      <button className="go" onClick={go} disabled={!diff.length || !!wrong.length || busy}>{busy ? 'Publishing...' : diff.length ? `Publish ${diff.length} ${diff.length === 1 ? 'change' : 'changes'}` : 'Nothing to publish'}</button></header>
    <nav><ul><li><button aria-current={tab === 'you'} onClick={() => setTab('you')}>About you</button></li></ul>
      <h2>Places</h2><ul>{draft.places.map((p, i) => <li key={p.id}><button aria-current={tab === p.id} onClick={() => setTab(p.id)}><Swatch inks={draft.inks[p.inks]} /><span>{p.title || 'Untitled'}{p.hidden && <small> (hidden)</small>}</span></button>{tab === p.id && <span className="move"><button disabled={!i} onClick={() => shift(i, -1)} aria-label="Move up">↑</button><button disabled={i === draft.places.length - 1} onClick={() => shift(i, 1)} aria-label="Move down">↓</button></span>}</li>)}</ul><button className="add" onClick={() => addPlace()}>Add a place</button>
      <h2>The moon</h2><ul><li><button aria-current={tab === 'moon'} onClick={() => setTab('moon')}>What it says</button></li><li><button aria-current={tab === 'colours'} onClick={() => setTab('colours')}>Colours</button></li><li><button aria-current={tab === 'history'} onClick={openHistory}>Earlier versions</button></li></ul></nav>
    <main>
      {!!wrong.length && <div className="bad box" role="alert"><b>Fix these before publishing</b><ul>{wrong.map((w) => <li key={w}>{w}</li>)}</ul></div>}
      {tab === 'you' && <><header className="top"><h2>About you</h2></header>
        <fieldset><legend>The front page</legend><div className="two"><Text label="First name" help="Arches over the moon." value={draft.me.first} set={me('first')} /><Text label="Last name" value={draft.me.last} set={me('last')} /></div><Text label="What you are" value={draft.me.role} set={me('role')} /><Area label="Introduction" rows={3} value={draft.me.intro} set={me('intro')} /><Text label="Pink label" value={draft.me.status} set={me('status')} /><Area label="The story of your name" help="Shown in the list of places and the plain version." rows={4} value={draft.me.nameStory} set={me('nameStory')} /></fieldset>
        <fieldset><legend>How to reach you</legend><Text label="Email" type="email" value={draft.me.email} set={me('email')} /><Text label="GitHub" value={draft.me.github} set={me('github')} /><Text label="LinkedIn" value={draft.me.linkedin} set={me('linkedin')} /><small>The postbox has its own links. Change those under “{draft.places.find((p) => p.section === 'contact')?.title}”.</small></fieldset>
        <fieldset><legend>Search engines and shared links</legend><Text label="Page title" value={draft.site.title} set={site('title')} /><Area label="Description" value={draft.site.description} set={site('description')} /><Text label="Address of the site" value={draft.site.url} set={site('url')} /></fieldset></>}
      {place && <PlaceEditor key={place.id} c={draft} p={place} uploads={uploads} addUpload={(k, d) => setUploads((u) => ({ ...u, [k]: d }))} set={(f, tag) => setPlace(place.id, f, tag)} duplicate={() => addPlace(place)} rename={(v) => { const id = unique(v, place.id); setPlace(place.id, (p) => ({ ...p, id }), 'id'); setTab(id); }} remove={() => { edit((c) => ({ ...c, places: c.places.filter((p) => p.id !== place.id) }), `del${place.id}`); setTab('you'); setNote({ text: `Deleted ${place.title}. Press Undo to bring it back.` }); }} />}
      {tab === 'moon' && <><header className="top"><h2>What the moon says</h2></header><p>Put one line on each row. The moon picks one at random.</p><fieldset>{Object.entries(QUIPS).map(([k, l]) => <Area key={k} label={l} rows={Math.max(2, (draft.quips[k] ?? []).length)} value={(draft.quips[k] ?? []).join('\n')} set={(v) => edit((c) => ({ ...c, quips: { ...c.quips, [k]: v.split('\n') } }), `q.${k}`)} />)}</fieldset></>}
      {tab === 'colours' && <><header className="top"><h2>Colours</h2><button onClick={() => { let n = 2; while (draft.inks[`mix-${n}`]) n++; edit((c) => ({ ...c, inks: { ...c.inks, [`mix-${n}`]: { ...c.inks.festival } } }), 'inkadd'); }}>Add a set</button></header><p>The whole world is printed with five colours at a time. Each place uses one set, and “festival” is the front page.</p>
        {Object.entries(draft.inks).map(([name, set]) => { const users = draft.places.filter((p) => p.inks === name); return <fieldset key={name} className="inks"><legend>{name}</legend>{(['sky', 'moon', 'shade', 'accent', 'ink'] as const).map((k) => <label key={k}><input type="color" value={set[k]} onChange={(e) => edit((c) => ({ ...c, inks: { ...c.inks, [name]: { ...c.inks[name], [k]: e.target.value.toUpperCase() } } }), `ink.${name}.${k}`)} />{{ sky: 'Sky', moon: 'Ground', shade: 'Shadows', accent: 'Accent', ink: 'Outlines' }[k]}</label>)}<small>{name === 'festival' ? 'Front page. ' : ''}{users.length ? `Used by ${users.map((u) => u.title).join(', ')}` : name === 'festival' ? '' : 'Not used'}</small>{!users.length && name !== 'festival' && <button onClick={() => edit((c) => { const { [name]: _, ...rest } = c.inks; return { ...c, inks: rest }; }, `inkdel${name}`)}>Delete</button>}</fieldset>; })}</>}
      {tab === 'history' && <><header className="top"><h2>Earlier versions</h2></header>{!key ? <p>Sign in to see earlier versions of your site.</p> : !past ? <p>Loading...</p> : <ul className="past">{past.map((v, i) => <li key={v.sha}><div><b>{v.message.replace(/^Portal: /, '')}</b><small>{new Date(v.date).toLocaleString()}</small></div>{i === 0 ? <small>Live now</small> : <button onClick={async () => { try { const r = await load(withToken(key), v.sha); edit(() => r.content, `v${v.sha}`); setNote({ text: 'That version is loaded. Look around, then press Publish to bring it back.' }); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } }}>Bring back</button>}</li>)}</ul>}
        {!!diff.length && <><h3>Not published yet</h3><ul className="diff">{diff.map((d) => <li key={d}>{d}</li>)}</ul><button onClick={() => { fresh(key).then(() => { setTab('you'); setNote({ text: 'Back to what’s live.' }); }).catch((e) => setNote({ text: (e as Error).message, bad: true })); }}>Start again from the live site</button></>}</>}
    </main>
    <aside><iframe ref={frame} src="/?preview" title="Live preview of your site" /></aside>
    {signing && <div className="over"><SignIn done={signIn} close={() => setSigning(false)} /></div>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
