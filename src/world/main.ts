import '@fontsource/shrikhand/400.css';
import '@fontsource-variable/anek-latin/wdth.css';
import '../style.css';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import raw from '../../content/content.json';
import { SECTIONS, type Content, type Place, type Section } from '../content';
import { detailsHtml, esc, plainHtml } from '../plain';
import { inkMat, Press, PAPER, R, setInks, shared, SUN, pal } from './ink';
import { dirOf, EYES, face, height, makePlanet, makeScatter, MOUTH, NOSE, setPads } from './planet';
import { makeHare } from './hare';
import { makeStray, TOYS, type Api, type Toy } from './places';
import * as sound from './sound';

const V = THREE.Vector3, { damp, clamp } = THREE.MathUtils, $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const html = document.documentElement, preview = new URLSearchParams(location.search).has('preview') && parent !== window;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

// ---- stage
const canvas = $<HTMLCanvasElement>('#moon'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.autoClear = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.5, 900), press = new Press();
const planet = makePlanet(); scene.add(planet.mesh);
const hare = makeHare(); scene.add(hare.root);
let W = 1, H = 1, dpr = 1, quality = 1, moonPx = 100, raise = 0; // raise: how far the cover moon sits above the middle, to leave room for words on a phone
const DIST = () => { const f = Math.tan((cam.fov * Math.PI) / 360), want = moonPx / (H / 2); return R / Math.sin(Math.atan(want * f)); };
function resize() {
  W = innerWidth; H = innerHeight; moonPx = Math.min(W * (W > H ? 0.186 : 0.272), H * 0.3); raise = W < H ? H * 0.1 : 0; cam.aspect = W / H; cam.fov = W < H ? 62 : 50;
  dpr = Math.min(devicePixelRatio, 2, Math.sqrt(3.4e6 / (W * H))) * quality; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); press.size(W, H, dpr);
  drawTitle();
}

// ---- the hare
const u = dirOf(-8, 47), f = new V(), cf = new V(), tangent = (to: THREE.Vector3, at: THREE.Vector3, out = new V()) => out.copy(to).addScaledVector(at, -to.dot(at)).normalize();
tangent(NOSE, u, f).negate(); cf.copy(f);
const hareAt = new V(), look = new V(), m4 = new THREE.Matrix4(), side = new V();
let phase = 0, go = 0, lift = 0, turn = 0, target: THREE.Vector3 | null = null, held = false;
type Flight = { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; high: number; then?: () => void; face?: THREE.Vector3 };
let flight: Flight | null = null;

// ---- camera
let state: 'asleep' | 'laughing' | 'awake' = 'asleep', zoom = 1, zoomT = 1, shift = new THREE.Vector2(), shiftT = new THREE.Vector2();
let high = 0; const BROW = dirOf(0, -4);
const orbit = new V(0.24, 0.1, 1).normalize(), orbitUp = new V(0, 1, 0);

// ---- moon's mood
let laughT = 0, laughSize = 0, tremor = 0, tickle = 0, lid = 1, joy = 0, open = 0, wince = 0, sneezeT = 0, cool = { eye: 0, nose: 0, idle: 14, dark: 0, mouth: 0 }, iris = 2, irisT = 2, swallowed = false;
const pointer = new THREE.Vector2(), gaze = new THREE.Vector2();
const keys = new Set<string>();

let content = raw as Content;
type Spot = { p: Place; d: THREE.Vector3; toy: Toy; tag: HTMLButtonElement; tagH: number; tagW: number; was?: boolean };
let spots: Spot[] = [], near: Spot | null = null, opened: Spot | null = null, refresh: (() => void) | null = null, hover: Spot | null = null;
const world = new THREE.Group(); scene.add(world); let grass: THREE.Object3D;
/** Where the hare lands when it visits: in front of the place, with the sun behind it. */
const landing = (s: Spot) => s.d.clone().addScaledVector(tangent(SUN, s.d), (s.toy.solid + 4.2) / R).normalize();
const clickable: THREE.Object3D[] = [];
const STRAYS = [[2, 36], [-38, -38], [48, 60], [122, -4], [-142, -22], [-165, 52], [98, -62]].map(([a, b]) => ({ d: dirOf(a, b), state: 0, toy: makeStray() }));
STRAYS.forEach((s) => scene.add(s.toy.group));
const stats = { hops: 0, metres: 0, laughs: 0, visited: new Set<string>(), start: performance.now(), found: 0, home: 0, following: 0, total: STRAYS.length };
const frames: number[] = [];
const api: Api = { stats, frames, tremor: () => tremor, say, laugh: bigLaugh, orbit: () => { closeCard(); lookDown(); }, placeCount: () => spots.length };

// ---- things that fly about
const BITS = 90, bits = Array.from({ length: BITS }, () => ({ p: new V(), v: new V(), life: 0 }));
const bitMeshes = (['accent', 'moon', 'shade'] as const).map((role) => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.34, 0.1), inkMat({ role, flat: true }), BITS / 3); m.frustumCulled = false; scene.add(m); return m; });
let bitN = 0;
function burst(at: THREE.Vector3, n: number, force: number) { const up = at.clone().normalize(); for (let i = 0; i < n; i++) { const b = bits[bitN++ % BITS]; b.p.copy(at); b.v.randomDirection().multiplyScalar(force * 0.6).addScaledVector(up, force * (0.5 + Math.random() * 0.7)); b.life = 0.8 + Math.random() * 1.2; } }
const PRINTS = 240, prints = new THREE.InstancedMesh(new THREE.CircleGeometry(0.2, 10).rotateX(-Math.PI / 2), inkMat({ role: 'ink', flat: true, id: 0.06 }), PRINTS); prints.frustumCulled = false; prints.count = 0; scene.add(prints); let printN = 0;
const trail: THREE.Vector3[] = [];

function stand(o: THREE.Object3D, d: THREE.Vector3, fwd: THREE.Vector3, h = 0) {
  side.crossVectors(d, fwd).normalize(); look.crossVectors(side, d); m4.makeBasis(side, d, look); o.quaternion.setFromRotationMatrix(m4); o.position.copy(d).multiplyScalar(R + height(d) + h);
}
const free = (o: THREE.Object3D) => o.traverse((x) => { if (x instanceof THREE.Mesh) { x.geometry.dispose(); [x.material].flat().forEach((m) => { m.uniforms?.uMap?.value?.dispose(); m.dispose(); }); } });

// ---- build everything from the content file. The portal calls this again on every edit.
function build(c: Content) {
  content = c; const reopen = opened?.p.id, was = opened?.d, old = [...world.children]; world.clear(); clickable.length = 0; $('#tags').innerHTML = '';
  const live = c.places.filter((p) => !p.hidden && TOYS[p.kind]);
  setPads(live.map((p) => dirOf(p.lon, p.lat))); planet.reshape();
  spots = live.map((p) => {
    const d = dirOf(p.lon, p.lat), toy = TOYS[p.kind](api), tag = document.createElement('button');
    stand(toy.group, d, tangent(SUN, d)); world.add(toy.group); toy.group.updateMatrixWorld(true);
    toy.group.traverse((o) => { if (o.userData.click) { o.userData.toy = toy; clickable.push(o); } });
    tag.className = 'tag'; tag.innerHTML = `<b>${esc(p.sign || p.title)}</b><span>${esc(p.title)}</span>`; $('#tags').append(tag);
    const s: Spot = { p, d, toy, tag, tagH: 40, tagW: 160 }; tag.addEventListener('click', () => (near === s && zoomT < 0.5 ? openCard(s) : travel(s)));
    tag.addEventListener('pointerenter', () => { hover = s; }); tag.addEventListener('pointerleave', () => { if (hover === s) hover = null; });
    return s;
  });
  const sc = makeScatter((d) => d.angleTo(dirOf(0, -6)) < 0.9 || spots.some((s) => s.d.angleTo(d) < (s.toy.solid + 2.5) / R || landing(s).angleTo(d) < 3.5 / R)); world.add(sc.group);
  const stem = new THREE.CylinderGeometry(0.09, 0.14, 1, 8).translate(0, 0.5, 0), cap = new THREE.SphereGeometry(0.55, 18, 10, 0, 6.3, 0, 1.7).scale(1, 0.75, 1).translate(0, 0.9, 0);
  const shrooms = sc.spots(120, (k) => 0.6 + k * k * 1.9); sc.add(stem, inkMat({ role: 'paper', bend: true, id: 0.2 }), shrooms); sc.add(cap, inkMat({ role: 'accent', bend: true, id: 0.4 }), shrooms);
  const curl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(0, 0, 0), new V(0.05, 0.9, 0), new V(0.35, 1.5, 0), new V(0.75, 1.45, 0), new V(0.72, 1.12, 0), new V(0.5, 1.15, 0)]), 22, 0.085, 7); sc.add(curl, inkMat({ role: 'shade', bend: true, id: 0.3 }), sc.spots(150, (k) => 0.6 + k * 1.2));
  const tuft = mergeGeometries([-0.5, 0.05, 0.6].map((a, i) => new THREE.ConeGeometry(0.075, 1 - Math.abs(a) * 0.5, 5).translate(0, 0.45, 0).rotateZ(a).rotateY(i))); grass = sc.add(tuft, inkMat({ role: 'ink', bend: true, flat: true, id: 0.35 }), sc.spots(420, (k) => 0.45 + k * 0.6));
  const stone = new THREE.IcosahedronGeometry(0.5, 1); { const p = stone.attributes.position; const v = new V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.85 + 0.3 * Math.abs(Math.sin(v.x * 9 + v.y * 5 + v.z * 7))); p.setXYZ(i, v.x, v.y * 0.7, v.z); } stone.setAttribute('normal', p.clone()); } sc.add(stone, inkMat({ role: 'moon', id: 0.25 }), sc.spots(110, (k) => 0.5 + k * k * 2.4));
  STRAYS.forEach((s) => { if (s.state === 0) stand(s.toy.group, s.d, tangent(SUN, s.d)); });
  $('#plain').innerHTML = plainHtml(c); drawIndex(); drawTitle();
  opened = null; refresh = null; old.forEach(free); // after the new ones exist, so the shaders stay warm
  const again = spots.find((s) => s.p.id === reopen); if (again && was && again.d.angleTo(was) > 0.01) { u.copy(landing(again)); tangent(again.d, u, f); cf.copy(f); }
  const y = $('#card').scrollTop; if (again) { openCard(again, false); $('#card').scrollTop = y; } else if (reopen) closeCard();
}

// ---- words on the page
function drawTitle() {
  const r = moonPx, a = r * 1.17, fs = Math.min(r * 0.52, (r * 5.4) / Math.max(content.me.first.length, 8)), b = r * 1.17 + fs * 0.66, S = r * 2, line = (id: string, t: string) => ['back', 'front'].map((k) => `<text class="${k}" font-size="${fs}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(t)}</textPath></text>`).join('');
  $('#title').style.setProperty('--raise', `${-raise}px`); $('#title').innerHTML = `<svg viewBox="${-S} ${-S} ${S * 2} ${S * 2}" width="${S * 2}" height="${S * 2}" aria-hidden="true"><defs><path id="over" d="M${-a} 0A${a} ${a} 0 0 1 ${a} 0"/><path id="under" d="M${-b} 0A${b} ${b} 0 0 0 ${b} 0"/></defs>${line('over', content.me.first)}${line('under', content.me.last)}</svg>`;
  $('#who').textContent = `${content.me.role}. ${content.me.intro}`; $('#status').textContent = content.me.status; $('#home').textContent = content.me.first;
}
function drawIndex() {
  const el = $('#index ul'); $('#story').textContent = content.me.nameStory; el.innerHTML = (Object.keys(SECTIONS) as Section[]).map((k) => { const list = spots.filter((s) => s.p.section === k); return list.length ? `<li><h3>${SECTIONS[k]}</h3>${list.map((s) => `<button data-go="${s.p.id}"><b>${esc(s.p.title)}</b><span>${esc(s.p.sign)}${stats.visited.has(s.p.id) ? ', visited' : ''}</span></button>`).join('')}</li>` : ''; }).join('');
  el.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => { $<HTMLDialogElement>('#index').close(); travel(spots.find((s) => s.p.id === b.dataset.go)!); }));
}
let sayTimer = 0;
function say(s?: string) { if (!s) return; const el = $('#says'); el.textContent = s; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); clearTimeout(sayTimer); sayTimer = window.setTimeout(() => el.classList.remove('on'), 1800 + s.length * 55); }
const quip = (k: string) => say(pick(content.quips[k] ?? []));

function openCard(s: Spot, focus = true) {
  opened = s; stats.visited.add(s.p.id); const el = $('#card'), p = s.p;
  el.innerHTML = `<button class="x" aria-label="Close">Close</button><header><p>${esc(p.sign)}</p><h2 tabindex="-1">${esc(p.title)}</h2></header><div class="in"><p class="meta">${esc(p.meta)}</p><p class="lead">${esc(p.lead)}</p><div class="toy"></div>${detailsHtml(p)}${p.tags.length ? `<p class="tags">${p.tags.filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}</div>`;
  const box = el.querySelector<HTMLElement>('.toy')!; refresh = s.toy.panel?.(box) || null; if (!box.innerHTML) box.remove(); refresh?.();
  el.querySelector('.x')!.addEventListener('click', closeCard); el.hidden = false; el.scrollTop = 0; html.classList.add('reading'); if (focus) el.querySelector('h2')!.focus({ preventScroll: true });
  if (!preview) history.replaceState(null, '', `#${p.id}`); aim(); if (focus) sound.chime(2);
}
function closeCard() { if (!opened && $('#card').hidden) return; const back = opened?.tag; opened = null; refresh = null; $('#card').hidden = true; html.classList.remove('reading'); if (!preview) history.replaceState(null, '', location.pathname + location.search); aim(); if (back?.offsetParent) back.focus({ preventScroll: true }); }
function aim() { const c = $('#card'); if (!opened) shiftT.set(0, 0); else if (W > 800) shiftT.set(c.offsetWidth / 2, 0); else shiftT.set(0, c.offsetHeight / 2 - 20); }

// ---- big moments
function bigLaugh(size: number) { laughT = 1 + size * 1.3; laughSize = size; tremor = Math.max(tremor, size); stats.laughs++; sound.laugh(size); if (size > 0.5) quip('laugh'); }
function giggle(k: number) { if (state !== 'asleep') return; const was = tickle; tickle += k; sound.wake(); if (Math.floor(tickle * 4) > Math.floor(was * 4) && tickle < 1) { sound.laugh(0.12 + tickle * 0.25); say(content.quips.wake?.[Math.floor(tickle * 4) % content.quips.wake.length]); tremor = 0.25; } if (tickle >= 1) wakeUp(); }
function wakeUp() {
  state = 'laughing'; html.classList.add('awake'); bigLaugh(1);
  setTimeout(() => { state = 'awake'; const id = location.hash.slice(1), s = spots.find((x) => x.p.id === id); if (s) return travel(s); zoomT = 0; flight = { from: dirOf(0, 20), to: u.clone(), t: 0, dur: calm ? 0.01 : 3, high: 62, then: () => { quip('land'); hint(); } }; if (calm) zoom = 0; }, calm ? 500 : 2100);
}
function hint() { const h = $('#hint'); h.textContent = touch ? 'Hold a finger where you want to hop. Pinch to see the whole moon.' : 'Click or hold to hop there, or use the arrow keys. Scroll out to see the whole moon.'; h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 9000); }
/** Throw the hare to a place and open its card. */
function travel(s: Spot, open = true) {
  if (state === 'asleep') { state = 'awake'; html.classList.add('awake'); }
  closeCard(); hover = null; const to = landing(s), far = u.angleTo(to); target = null; zoomT = 0; sound.wake(); sound.puff(700, 0.4, 0.15);
  flight = { from: u.clone(), to, t: 0, dur: calm || far < 0.05 ? 0.01 : 0.9 + far * 0.75, high: 4 + far * 16, face: s.d, then: () => { if (open) openCard(s); } };
}
function lookDown() { orbit.copy(u); orbitUp.copy(cf); zoomT = 1; }

// ---- hands
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), fingers = new Map<number, { x: number; y: number }>(); let down: { x: number; y: number; moved: number; at: number } | null = null, pinch = 0;
const aimRay = (x: number, y: number) => { ndc.set((x / W) * 2 - 1, 1 - (y / H) * 2); ray.setFromCamera(ndc, cam); };
const sphere = new THREE.Sphere(new V(), R + 0.5);
const ground = (x: number, y: number) => { aimRay(x, y); const p = ray.ray.intersectSphere(sphere, new V()); return p?.normalize() ?? null; };
const overMoon = (x: number, y: number) => Math.hypot(x - W / 2, y - H / 2 + raise) < moonPx * 1.05;
canvas.addEventListener('pointerdown', (e) => { sound.wake(); try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); down = { x: e.clientX, y: e.clientY, moved: 0, at: performance.now() }; pointer.set(e.clientX, e.clientY); if (state === 'asleep' && overMoon(e.clientX, e.clientY)) giggle(0.2); if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); held = false; } else if (state === 'awake' && zoomT < 0.5) held = true; });
addEventListener('pointermove', (e) => {
  const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y; pointer.set(e.clientX, e.clientY); feather(dx, dy);
  if (state === 'asleep') { if (overMoon(e.clientX, e.clientY)) giggle(Math.min(60, Math.hypot(dx, dy)) / 1500); return; }
  if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (down) down.moved += Math.hypot(dx, dy);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); wheel((pinch - d) * 0.004); pinch = d; return; }
  if (zoomT > 0.5) { const right = side.setFromMatrixColumn(cam.matrixWorld, 0), up2 = look.setFromMatrixColumn(cam.matrixWorld, 1), k = 0.42 / moonPx; const q = new THREE.Quaternion().setFromAxisAngle(up2, -dx * k * 2).multiply(new THREE.Quaternion().setFromAxisAngle(right, -dy * k * 2)); orbit.applyQuaternion(q); orbitUp.applyQuaternion(q); }
});
const lift_ = (e: PointerEvent) => {
  fingers.delete(e.pointerId); const d = down; if (fingers.size) return; held = false; down = null; if (!d || e.type === 'pointercancel' || d.moved > 10 || state !== 'awake') return;
  aimRay(e.clientX, e.clientY); const hit = ray.intersectObjects(clickable, false)[0], g = ground(e.clientX, e.clientY);
  if (hit && hit.distance < 70 && zoomT < 0.5 && (!g || hit.distance < ray.ray.origin.distanceTo(g.clone().multiplyScalar(R)) + 4)) { hit.object.userData.toy.click(hit.object.userData.click); return; }
  if (!g) return; if (zoomT > 0.5) { const s = [...spots].sort((a, b) => a.d.angleTo(g) - b.d.angleTo(g))[0]; if (s && s.d.angleTo(g) < 0.16) return travel(s); target = null; zoomT = 0; flight = { from: u.clone(), to: g, t: 0, dur: calm ? 0.01 : 1 + u.angleTo(g) * 0.7, high: 5 + u.angleTo(g) * 15 }; } else target = g;
};
canvas.addEventListener('pointerup', lift_); canvas.addEventListener('pointercancel', lift_);
function wheel(k: number) { if (state !== 'awake' || flight) return; if (zoomT < 0.02 && k > 0) { orbit.copy(u); orbitUp.copy(cf); closeCard(); } zoomT = clamp(zoomT + k, 0, 1); }
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (state === 'asleep') return giggle(0.05); wheel(clamp(e.deltaY, -120, 120) * 0.0016); }, { passive: false });
const MOVE: Record<string, [number, number]> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
addEventListener('keydown', (e) => {
  if (html.classList.contains('flat') || $<HTMLDialogElement>('#index').open || e.ctrlKey || e.metaKey || e.altKey) return; const on = document.activeElement, typing = on instanceof HTMLButtonElement || on instanceof HTMLAnchorElement;
  if (e.code === 'Escape') return closeCard(); if (on?.closest?.('#card') && e.code in MOVE) { if (e.code.startsWith('Arrow')) return; }
  if (state === 'asleep' && !typing && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); return giggle(0.26); }
  if (state !== 'awake') return; if (e.code in MOVE) { sound.wake(); keys.add(e.code); target = null; if (zoomT > 0.4) zoomT = 0; if (e.code.startsWith('Arrow')) e.preventDefault(); }
  if (e.code === 'KeyM') zoomT > 0.5 ? (zoomT = 0) : lookDown(); if ((e.code === 'Enter' || e.code === 'KeyE') && !typing && near && !opened) { e.preventDefault(); openCard(near); }
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); held = false; fingers.clear(); });

const plume = $('#feather'); let fr = 0;
function feather(dx: number, dy: number) { if (state !== 'asleep') return; fr = damp(fr, clamp(dx * 3 - dy, -50, 50), 8, 0.03); plume.style.transform = `translate(${pointer.x}px,${pointer.y}px) rotate(${fr}deg)`; plume.classList.add('on'); }

// ---- buttons
$('#home').addEventListener('click', () => { if (state !== 'awake') return; closeCard(); orbit.set(0.24, 0.1, 1).normalize(); orbitUp.set(0, 1, 0); zoomT = 1; });
$('#tickle').addEventListener('click', () => { giggle(0.34); });
$('#open-index').addEventListener('click', () => { drawIndex(); $<HTMLDialogElement>('#index').showModal(); });
$('#index .x').addEventListener('click', () => $<HTMLDialogElement>('#index').close());
$('#index').addEventListener('click', (e) => { if (e.target === e.currentTarget) $<HTMLDialogElement>('#index').close(); });
const soundButton = () => $('#sound').setAttribute('aria-pressed', String(!sound.muted));
$('#sound').addEventListener('click', () => { sound.wake(); sound.setMuted(!sound.muted); soundButton(); }); soundButton();
function route() { const flat = location.hash === '#plain'; html.classList.toggle('flat', flat); if (flat) { scrollTo(0, 0); return; } const s = spots.find((x) => `#${x.p.id}` === location.hash); if (s && state === 'awake' && opened !== s) travel(s); }
addEventListener('hashchange', route);

// ---- every frame
const tmp = new V(), want = new V(), camW = new V(), look0 = new V(), up0 = new V(), dirA = new V(), dirB = new V(), color = new THREE.Color();
function move(dt: number, t: number) {
  if (flight) {
    const fl = flight; fl.t += dt / fl.dur; const k = Math.min(1, fl.t), e = ease(k), ang = fl.from.angleTo(fl.to); const prev = tmp.copy(u);
    if (ang > 1e-4) u.copy(fl.from).multiplyScalar(Math.sin((1 - e) * ang)).addScaledVector(fl.to, Math.sin(e * ang)).normalize();
    lift = Math.sin(Math.PI * (fl.high > 60 ? 0.5 + k * 0.5 : k)) * fl.high; if (prev.distanceToSquared(u) > 1e-9) tangent(want.copy(u).sub(prev), u, f); else tangent(f.clone(), u, f); tangent(cf.lerp(f, Math.min(1, dt * 3)).clone(), u, cf); turn = k * Math.PI * 2 * Math.max(1, Math.round(fl.dur));
    if (k >= 1) { flight = null; lift = 0; turn = 0; trail.length = 0; if (fl.face) { tangent(fl.face, u, f); cf.copy(f); } sound.thud(); tremor = Math.max(tremor, 0.5); burst(tmp.copy(u).multiplyScalar(R + height(u)), 24, 6); fl.then?.(); }
    return;
  }
  let moving = false; const x = [...keys].reduce((a, c) => [a[0] + MOVE[c][0], a[1] + MOVE[c][1]], [0, 0]);
  if (held && !pinchOn()) { const g = ground(pointer.x, pointer.y); if (g && down && (performance.now() - down.at > 180 || down.moved > 10)) target = g; }
  if (x[0] || x[1]) { side.crossVectors(cf, u); want.copy(cf).multiplyScalar(x[1]).addScaledVector(side, x[0]).normalize(); moving = true; }
  else if (target) { if (u.angleTo(target) * R < 0.5) target = null; else { tangent(target, u, want); moving = true; } }
  if (zoom > 0.6) moving = false;
  go = damp(go, moving ? 1 : 0, moving ? 10 : 7, dt);
  if (moving) { f.lerp(want, 1 - Math.exp(-dt * 9)); tangent(f.clone(), u, f); }
  if (go > 0.03) {
    const step = 11.5 * go * dt; u.addScaledVector(f, step / R).normalize(); tangent(f.clone(), u, f); stats.metres += step * 0.4; const was = phase; phase += step / 2.7;
    if (Math.floor(was) !== Math.floor(phase)) { stats.hops++; tremor = Math.max(tremor, 0.12); sound.hop(); burst(tmp.copy(u).multiplyScalar(R + height(u) + 0.1), 3, 2); side.crossVectors(u, f); for (const s of [-0.24, 0.24]) { const d = tmp.copy(u).addScaledVector(side, s / R).normalize(); m4.makeBasis(side.clone(), d.clone(), look.crossVectors(side, d).clone()); m4.setPosition(d.multiplyScalar(R + height(d) + 0.09)); prints.setMatrixAt(printN % PRINTS, m4); printN++; prints.count = Math.min(PRINTS, printN); } prints.instanceMatrix.needsUpdate = true; if (stats.metres > 14) $('#hint').classList.remove('on'); }
    for (const s of spots) { const a = u.angleTo(s.d), min = (s.toy.solid + 0.6) / R; if (s.toy.solid && a < min) { tangent(u, s.d, want); u.copy(s.d).multiplyScalar(Math.cos(min)).addScaledVector(want, Math.sin(min)).normalize(); if (target && target.angleTo(s.d) < min + 0.01) target = null; } }
  } else phase = Math.ceil(phase);
  lift = Math.abs(Math.sin(phase * Math.PI)) * 0.95 * go;
  tangent(cf.lerp(f, 1 - Math.exp(-dt * 1.5 * go)).clone(), u, cf);
  if (!trail.length || trail[0].distanceTo(u) * R > 0.3) { trail.unshift(u.clone()); trail.length = Math.min(trail.length, 60); }
}
const pinchOn = () => fingers.size > 1;

function mood(dt: number, t: number) {
  laughT = Math.max(0, laughT - dt); tremor = Math.max(0, tremor - dt * 1.3); wince = Math.max(0, wince - dt); for (const k in cool) cool[k as keyof typeof cool] = Math.max(0, cool[k as keyof typeof cool] - dt);
  const ha = laughT > 0 ? Math.min(1, laughT * 2) : 0; shared.uLaugh.value = damp(shared.uLaugh.value, ha * laughSize * (calm ? 0.12 : 0.8), 7, dt);
  const toMouth = u.angleTo(MOUTH), awake = state === 'awake' && zoom < 0.5 && !flight, bite = awake && toMouth < 0.72 && !swallowed;
  lid = damp(lid, state === 'asleep' ? 1 - Math.min(0.75, tickle * 0.8) * (0.7 + 0.3 * Math.sin(t * 5)) : wince ? 1 : Math.sin(t * 0.9) > 0.995 || Math.sin(t * 2.3 + 1) > 0.997 ? 1 : 0, wince ? 22 : 13, dt); joy = damp(joy, ha > 0 && laughSize > 0.4 ? 1 : state === 'asleep' ? tickle * 0.35 : 0, 10, dt);
  open = damp(open, ha ? (0.45 + 0.5 * Math.abs(Math.sin(t * 9))) * laughSize : sneezeT > 0 ? 0.35 : bite ? 0.85 : state === 'asleep' ? 0.05 + 0.05 * Math.sin(t * 1.8) + tickle * 0.15 : 0.12, 11, dt);
  face.uLid.value = clamp(lid, 0, 1); face.uJoy.value = joy; face.uOpen.value = open;
  if (state === 'awake' && zoom < 0.7) { const a = Math.atan2(u.x, u.z), b = Math.asin(u.y); gaze.set(clamp(a * 1.6, -1, 1), clamp((b - 0.24) * 1.8, -1, 1)); } else gaze.set(clamp((pointer.x - W / 2) / (W / 3), -1, 1), clamp((H / 2 - pointer.y) / (H / 3), -1, 1)); face.uGaze.value.lerp(gaze, 1 - Math.exp(-dt * 7));
  if (sneezeT > 0) { sneezeT -= dt; if (sneezeT <= 0) { const left = spots.filter((s) => !stats.visited.has(s.p.id)), s = pick(left.length ? left : spots); tremor = 1; burst(tmp.copy(NOSE).multiplyScalar(R + 6), 60, 14); if (s) travel(s, false); } }
  if (awake && !preview) {
    if (u.angleTo(NOSE) < 0.075 && !cool.nose) { cool.nose = 12; sneezeT = 0.95; sound.sneeze(); quip('nose'); target = null; }
    if (EYES.some((e) => u.angleTo(e) < 0.15) && !cool.eye) { cool.eye = 9; wince = 1.6; quip('eye'); sound.note(300, 0.2, 0.12, 'square'); }
    if (bite && !cool.mouth) { cool.mouth = 25; quip('mouth'); }
    if (u.dot(SUN) < -0.4 && !cool.dark) { cool.dark = 1e9; quip('dark'); }
    if (go > 0.1 || opened) cool.idle = Math.max(cool.idle, 14); else if (!cool.idle) { cool.idle = 40; quip('idle'); }
    const mx = Math.atan2(u.x, u.z), my = Math.asin(u.y) + 0.33, q = 1 - (mx / 0.46) ** 2;
    if (bite && open > 0.5 && q > 0.2 && my < -0.17 * q && my > -0.42 * q) { swallowed = true; irisT = -0.1; sound.puff(300, 0.6, 0.3); target = null; setTimeout(() => { u.copy(dirOf(-172, -8)); tangent(new V(0, 1, 0), u, f); cf.copy(f); trail.length = 0; irisT = 2; sound.note(70, 0.5, 0.3, 'sawtooth'); quip('burp'); flight = { from: u.clone(), to: u.clone().addScaledVector(f, 0.25).normalize(), t: 0, dur: 1.4, high: 14 }; setTimeout(() => { swallowed = false; }, 1500); }, 750); }
  }
  iris = damp(iris, irisT, 6, dt); press.mat.uniforms.uIris.value = iris;
}

function lost(dt: number, t: number) {
  const den = spots.find((s) => s.p.kind === 'shelf'); let line = 0;
  STRAYS.forEach((s) => {
    s.toy.group.visible = s.state < 2; if (s.state === 2) return;
    if (s.state === 0) { s.toy.walk(t, 0.7); if (!flight && zoom < 0.4 && u.angleTo(s.d) * R < 1.9) { s.state = 1; stats.found++; quip('stray'); sound.chime(4, 440); burst(s.toy.group.position, 14, 5); } return; }
    line++; const at = trail[Math.min(trail.length - 1, line * 5)] ?? u, d = tmp.copy(s.d).lerp(at, 1 - Math.exp(-dt * 7)).normalize(), moved = s.d.distanceTo(d) * R; if (moved > 0.002) want.copy(d).sub(s.d); else want.copy(f); s.d.copy(d); stand(s.toy.group, s.d, tangent(want.clone(), s.d, want)); s.toy.walk(t, Math.min(1, moved * 12));
    if (den && !flight && u.angleTo(den.d) * R < den.toy.solid + 4.5) { s.state = 2; stats.home++; sound.chime(5, 392); burst(tmp.copy(den.toy.group.position).multiplyScalar(1.07), 26, 8); if (stats.home === stats.total) { quip('allStrays'); setTimeout(() => { bigLaugh(1); burst(tmp.copy(hareAt), 90, 16); }, 700); } }
  }); stats.following = line;
}

function view(dt: number) {
  zoom = damp(zoom, zoomT, state === 'awake' && zoomT === 0 && flight ? 1.7 : 5, dt); if (Math.abs(zoom - zoomT) < 0.001) zoom = zoomT; const e = ease(clamp(zoom, 0, 1));
  // Over the face the camera climbs, so you can see the expression. In flight it hangs above the hare and looks down.
  high = damp(high, clamp((1.02 - u.angleTo(BROW)) * 2.6, 0, 1) * 9 + (flight ? Math.min(lift, 40) * 0.5 : 0), 3.5, dt);
  const h = R + height(u) + lift * (flight ? 1 : 0.25), back = (W < H ? 11 : 9.5) + high * 0.75; hareAt.copy(u).multiplyScalar(R + height(u) + lift);
  camW.copy(u).multiplyScalar(h + 4.7 + high).addScaledVector(cf, -back); { const g = R + height(dirA.copy(camW).normalize()) + 1.6; if (camW.length() < g) camW.setLength(g); }
  look0.copy(u).multiplyScalar(h + 1.6 - high * 0.3 - (flight ? lift * 0.35 : 0)).addScaledVector(cf, 2.5); up0.copy(u);
  if (e > 0) { const rA = camW.length(), D = DIST(); dirA.copy(camW).normalize(); dirB.copy(orbit); const a = dirA.angleTo(dirB); if (a > 1e-3) { if (a > 3.1) dirB.addScaledVector(cf, 0.1).normalize(); const s = dirA.angleTo(dirB); camW.copy(dirA).multiplyScalar(Math.sin((1 - e) * s)).addScaledVector(dirB, Math.sin(e * s)).normalize(); } else camW.copy(dirA); camW.multiplyScalar(Math.exp(Math.log(rA) * (1 - e) + Math.log(D) * e)); look0.multiplyScalar(1 - e); up0.lerp(orbitUp, e); if (up0.lengthSq() < 1e-4) up0.copy(orbitUp); up0.normalize(); }
  cam.position.copy(camW); cam.up.copy(up0); cam.lookAt(look0); shift.lerp(shiftT, 1 - Math.exp(-dt * 6)); cam.setViewOffset(W, H, shift.x, shift.y + raise * e, W, H); cam.updateMatrixWorld();
  const j = calm ? 0 : tremor * tremor * 0.006; press.mat.uniforms.uJolt.value.set((Math.random() - 0.5) * j, (Math.random() - 0.5) * j);
}

const CSS = ['sky', 'moon', 'shade', 'ink', 'accent']; let painted = '';
function paint(dt: number) {
  near = null; let best = 1e9; for (const s of spots) { const d = u.angleTo(s.d) * R - s.toy.solid; if (d < best) { best = d; near = s; } } if (best > 7) near = null;
  const from = zoom > 0.5 ? hover : best < 13 ? spots.reduce((a, s) => (u.angleTo(s.d) * R - s.toy.solid < u.angleTo(a.d) * R - a.toy.solid ? s : a)) : null; setInks(content.inks[from?.p.inks ?? 'festival'] ?? content.inks.festival, 1 - Math.exp(-dt * (preview ? 30 : 3.2)));
  const now = pal.slice(0, 5).map((c) => `#${c.getHexString()}`); if (now.join() !== painted) { painted = now.join(); now.forEach((c, i) => html.style.setProperty(`--${CSS[i]}`, c)); for (const [k, i] of [['shade', 2], ['accent', 4], ['moon', 1]] as const) html.style.setProperty(`--on-${k}`, contrast(pal[i], pal[3]) > contrast(pal[i], color.set(PAPER)) ? now[3] : PAPER); }
}
const lum = (c: THREE.Color) => { const g = (x: number) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * g(c.r) + 0.7152 * g(c.g) + 0.0722 * g(c.b); }, contrast = (a: THREE.Color, b: THREE.Color) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

function tags() {
  const show = state === 'awake' && !flight, wide = W > 800; const order = [...spots].sort((a, b) => a.d.angleTo(u) - b.d.angleTo(u));
  const taken: number[][] = [], middle = dirB.copy(cam.position).normalize(); if (zoom > 0.5) order.sort((a, b) => a.d.angleTo(middle) - b.d.angleTo(middle));
  for (const s of order) {
    tmp.copy(s.d).multiplyScalar(R + height(s.d) + s.toy.tall + 0.8); const seen = dirA.copy(cam.position).sub(tmp).dot(s.d), dist = cam.position.distanceTo(tmp); tmp.project(cam);
    const here = near === s && zoom < 0.5; let on = show && tmp.z < 1 && Math.abs(tmp.x) < (here ? 2 : 0.98) && Math.abs(tmp.y) < (here ? 3 : 1) && opened !== s; if (zoom > 0.5) on &&= seen > dist * 0.42; else on &&= u.angleTo(s.d) * R < 46 && order.indexOf(s) < 3 && !(opened && !wide);
    const x = clamp(((tmp.x + 1) / 2) * W, s.tagW / 2 + 8, W - s.tagW / 2 - 8), y = Math.max(s.tagH + (wide ? 14 : 72), ((1 - tmp.y) / 2) * H);
    if (on && taken.some(([a, b, w, h]) => Math.abs(a - x) < (w + s.tagW) / 2 + 4 && y > b - h - 4 && b > y - s.tagH - 4)) on = false; if (on) taken.push([x, y, s.tagW, s.tagH]);
    s.tag.classList.toggle('on', on); if (s.tag.classList.toggle('near', here) !== s.was) { s.was = here; s.tagH = s.tag.offsetHeight; s.tagW = s.tag.offsetWidth; } s.tag.tabIndex = on ? 0 : -1; if (on) s.tag.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
  }
}

let last = performance.now(), slow = 0, tick = 0, before = 0, tuned = false;
function frame(now: number) {
  requestAnimationFrame(frame); if (html.classList.contains('flat') || document.hidden) { last = now; return; }
  const ms = now - last, dt = Math.min(0.05, ms / 1000); last = now; frames.push(ms); if (frames.length > 180) frames.shift(); const t = (shared.uTime.value += dt); step(dt, t);
  // If this device can't keep up, print at a lower resolution. If that doesn't help, the pixels weren't the problem, so put them back.
  if (tuned) return; slow = ms > 26 ? slow + 1 : Math.max(0, slow - 0.5); if (slow < 60) return;
  const avg = frames.slice(-50).reduce((a, b) => a + b, 0) / 50; if (before && avg > before * 0.88) { quality += 0.25; tuned = true; } else if (quality <= 0.5) tuned = true; else { before = avg; quality -= 0.25; } slow = 0; resize();
}
function step(dt: number, t: number) {
  if (state === 'awake') move(dt, t); mood(dt, t); lost(dt, t); view(dt); paint(dt); tags();
  grass.visible = zoom < 0.6; const big = 1 + ease(clamp(zoom, 0, 1)) * 3.4; stand(hare.root, u, f, lift); hare.root.scale.setScalar(big); hare.pose(Math.min(lift, 1), phase % 1, flight ? 0.6 : go, t, dt); hare.body.rotation.x += turn; shared.uHare.value.copy(hareAt); hare.root.visible = !swallowed || iris > 0.4;
  for (const s of spots) { const here = zoom > 0.5 || u.angleTo(s.d) * R < 48; s.toy.group.visible = here; if (here) s.toy.update?.(t, dt, u.angleTo(s.d) * R < 14 && zoom < 0.5); }
  bits.forEach((b, i) => { b.life -= dt; if (b.life > 0) { b.v.addScaledVector(tmp.copy(b.p).normalize(), -16 * dt); b.p.addScaledVector(b.v, dt); } m4.makeRotationFromEuler(new THREE.Euler(t * 5 + i, t * 3 + i * 2, 0)).scale(tmp.setScalar(b.life > 0 ? Math.min(1, b.life * 2) : 0.0001)).setPosition(b.p); bitMeshes[i % 3].setMatrixAt(Math.floor(i / 3), m4); }); bitMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  if ((tick += dt) > 0.15) { tick = 0; refresh?.(); }
  press.run(renderer, scene, cam);
}

setInks(content.inks.festival); resize(); build(content); addEventListener('resize', () => { resize(); aim(); });
if (preview) {
  html.classList.add('preview'); let wanted = '';
  addEventListener('message', (e) => { if (e.origin !== location.origin || e.source !== parent) return; if (e.data?.content) build(e.data.content); if (e.data?.show !== undefined) wanted = e.data.show;
    const s = spots.find((x) => x.p.id === wanted); if (s) { if (opened !== s && !flight) travel(s); return; } if (e.data?.show === undefined || flight) return; closeCard(); orbit.set(0.24, 0.1, 1).normalize(); orbitUp.set(0, 1, 0); zoomT = 1; if (e.data.cover) { state = 'asleep'; tickle = 0; html.classList.remove('awake'); } else { state = 'awake'; html.classList.add('awake'); } });
  parent.postMessage({ ready: true }, location.origin);
}
route(); html.classList.add('ready'); requestAnimationFrame(frame);
// Handy in the console, and used by the browser tests.
Object.assign(window, { moon: { step: (s: number, n = 1) => { for (let i = 0; i < n; i++) step(s, (shared.uTime.value += s)); }, get state() { return { state, zoom, zoomT, lift, flying: !!flight, near: near?.p.id, open: opened?.p.id, home: stats.home, found: stats.found, visited: stats.visited.size, hops: stats.hops, quality, fps: Math.round(1000 / (frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length))), at: u.toArray() }; }, go: (lon: number, lat: number, lon2 = lon, lat2 = lat + 5) => { state = 'awake'; html.classList.add('awake'); flight = null; zoom = zoomT = 0; u.copy(dirOf(lon, lat)); tangent(dirOf(lon2, lat2), u, f); cf.copy(f); trail.length = 0; }, travel: (id: string) => travel(spots.find((s) => s.p.id === id)!), laugh: bigLaugh, orbit: (lon: number, lat: number) => { state = 'awake'; html.classList.add('awake'); orbit.copy(dirOf(lon, lat)); orbitUp.set(0, 1, 0); zoom = zoomT = 1; } } });
