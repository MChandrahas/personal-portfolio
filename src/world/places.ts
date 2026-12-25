import * as THREE from 'three';
import { TeapotGeometry } from 'three/examples/jsm/geometries/TeapotGeometry.js';
import { inkMat, type Role } from './ink';
import { bell as ding, chime, note, paper as paperSound, puff, thud } from './sound';
import { Raft } from '../toys/raft';
import { Diners } from '../toys/diners';
import questions from '../toys/questions.json';
import { esc } from '../plain';
import type { Kind } from '../content';

export type Api = {
  stats: { hops: number; metres: number; laughs: number; visited: Set<string>; start: number; found: number; home: number; total: number; following: number };
  frames: number[]; tremor: () => number; say: (s: string) => void; laugh: (size: number) => void; orbit: () => void; placeCount: () => number;
};
export type Toy = {
  group: THREE.Group; solid: number; tall: number;
  update?: (t: number, dt: number, near: boolean) => void;
  click?: (name: string) => void;
  /** Fills the toy area of the card. Returns a function that refreshes it. */
  panel?: (el: HTMLElement) => (() => void) | void;
};

// ---- a small box of shapes
type O = { flat?: boolean; click?: string; rx?: number; ry?: number; rz?: number; map?: THREE.Texture; double?: boolean };
const mesh = (geo: THREE.BufferGeometry, role: Role, at: number[], to: THREE.Object3D, o: O = {}) => {
  const m = new THREE.Mesh(geo, inkMat({ role, flat: o.flat, map: o.map })); if (o.double) m.material.side = THREE.DoubleSide;
  m.position.set(at[0], at[1], at[2]); m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0); if (o.click) m.userData.click = o.click; to.add(m); return m;
};
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n = 24) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r: number) => new THREE.SphereGeometry(r, 24, 16);
const lathe = (pts: [number, number][], n = 36) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const board = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.strokeStyle = '#000'; const tex = new THREE.CanvasTexture(c); return { g, tex, w, h }; };
const G = () => new THREE.Group();
const button = (el: HTMLElement, sel: string, fn: (b: HTMLButtonElement) => void) => el.querySelectorAll<HTMLButtonElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
const clock = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

/** A lost file with legs. */
export function makeStray() {
  const g = G(), b = G(); g.add(b);
  mesh(box(0.8, 1, 0.14), 'paper', [0, 0.85, 0], b); mesh(box(0.26, 0.26, 0.16), 'accent', [0.29, 1.24, 0], b, { rz: 0.0 });
  for (const x of [-0.17, 0.17]) mesh(ball(0.065), 'ink', [x, 0.98, 0.09], b, { flat: true });
  for (const y of [0.74, 0.6]) mesh(box(0.46, 0.05, 0.16), 'ink', [0, y, 0], b, { flat: true });
  const legs = [-0.2, 0.2].map((x) => mesh(cyl(0.05, 0.07, 0.4, 8), 'ink', [x, 0.2, 0], g, { flat: true }));
  return { group: g, walk: (t: number, go: number) => { b.position.y = Math.abs(Math.sin(t * 9)) * 0.16 * go; b.rotation.z = Math.sin(t * 9) * 0.12 * go; legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 9 + i * Math.PI) * 0.8 * go; }); } };
}

const lanterns = (api: Api): Toy => {
  const g = G(), raft = new Raft(5), RAD = 4.3, at = (i: number, y = 3.3) => new THREE.Vector3(Math.sin((i / 5) * 6.283) * RAD, y, Math.cos((i / 5) * 6.283) * RAD);
  const skins = { leader: inkMat({ role: 'accent', flat: true }), candidate: inkMat({ role: 'paper', flat: true }), follower: inkMat({ role: 'moon' }), dead: inkMat({ role: 'ink' }) };
  const lamp = lathe([[0, -0.9], [0.45, -0.85], [0.85, -0.3], [0.85, 0.3], [0.45, 0.85], [0, 0.9]]);
  const lamps = raft.nodes.map((_, i) => {
    const p = at(i, 0), post = G(); post.position.copy(p); g.add(post);
    mesh(cyl(0.12, 0.2, 2.6, 10), 'ink', [0, 1.3, 0], post); mesh(cyl(0.6, 0.75, 0.3), 'shade', [0, 0.15, 0], post);
    const body = new THREE.Mesh(lamp, skins.follower); body.position.y = 3.3; body.userData.click = `lamp${i}`; post.add(body);
    mesh(cyl(0.35, 0.5, 0.22), 'ink', [0, 4.2, 0], post); mesh(cyl(0.45, 0.35, 0.2), 'ink', [0, 2.42, 0], post);
    const crown = G(); crown.position.y = 4.45; post.add(crown); mesh(cyl(0.62, 0.5, 0.34, 8), 'moon', [0, 0.17, 0], crown);
    for (let k = 0; k < 5; k++) mesh(new THREE.ConeGeometry(0.17, 0.5, 4), 'moon', [Math.sin(k * 1.257) * 0.48, 0.55, Math.cos(k * 1.257) * 0.48], crown);
    return { body, crown };
  });
  mesh(cyl(1.5, 1.7, 0.7, 32), 'shade', [0, 0.35, 0], g); mesh(cyl(1.6, 1.6, 0.12, 32), 'paper', [0, 0.76, 0], g);
  const pages = Array.from({ length: 9 }, (_, i) => mesh(cyl(0.7, 0.7, 0.2, 20), i % 2 ? 'accent' : 'paper', [Math.sin(i * 9) * 0.06, 0.95 + i * 0.22, Math.cos(i * 7) * 0.06], g));
  const sparks = Array.from({ length: 34 }, () => mesh(ball(0.17), 'paper', [0, 0, 0], g, { flat: true }));
  const tint = { ask: 'paper', vote: 'accent', beat: 'moon', ack: 'shade' } as const, mats = Object.fromEntries(Object.entries(tint).map(([k, r]) => [k, inkMat({ role: r, flat: true })]));
  const wall = mesh(box(9.4, 0.5, 0.18), 'accent', [0, 0.3, 0], g); let n = 0, led = -1;
  const flip = (i: number) => { raft.toggle(i); raft.nodes[i].alive ? note(660, 0.3) : puff(500, 0.3, 0.2); };
  return {
    group: g, solid: 1.9, tall: 6,
    update(_t, dt, near) {
      raft.tick(Math.min(dt, 0.05));
      raft.nodes.forEach((x, i) => { lamps[i].body.material = skins[x.alive ? x.role : 'dead']; const s = x.alive && x.role === 'leader' ? 1 : 0; lamps[i].crown.scale.setScalar(Math.max(0.001, THREE.MathUtils.damp(lamps[i].crown.scale.x, s, 9, dt))); });
      sparks.forEach((s, i) => { const m = raft.msgs[i]; s.visible = !!m; if (!m) return; s.position.lerpVectors(at(m.from), at(m.to), m.at); s.position.y += Math.sin(m.at * Math.PI) * 1.5; s.material = mats[m.kind]; });
      const l = raft.leader(); pages.forEach((p, i) => { p.visible = i < Math.min(9, l?.commit ?? 0); });
      wall.visible = raft.split; wall.rotation.y = 0.314 + Math.PI / 2; wall.position.set(0.9, 0.3, 1.2);
      if (l && l.id !== led) { led = l.id; if (near) chime(3, 523); }
    },
    click: (name) => flip(+name.slice(4)),
    panel(el) {
      el.innerHTML = `<p>These lanterns run a real election, slowed down. Tap one to blow it out, and see who takes over.</p><p class="say" aria-live="polite"></p><div class="row"><button data-a="kill">Blow out the leader</button><button data-a="light">Relight them all</button><button data-a="cut">Cut them in two</button><button data-a="write">Write something down</button></div>`;
      button(el, '[data-a]', (b) => {
        const l = raft.leader();
        if (b.dataset.a === 'kill' && l) flip(l.id);
        if (b.dataset.a === 'light') raft.nodes.forEach((x) => { if (!x.alive) flip(x.id); });
        if (b.dataset.a === 'cut') { raft.split = !raft.split; b.textContent = raft.split ? 'Join them again' : 'Cut them in two'; thud(); }
        if (b.dataset.a === 'write' && raft.write(`note ${++n}`)) paperSound();
      });
      const say = el.querySelector('.say')!;
      return () => {
        const up = raft.nodes.filter((x) => x.alive).length, l = raft.leader();
        const text = up < 3 ? `Only ${up} of 5 are lit. That's no majority, so nobody can lead.` : l ? `Lantern ${l.id + 1} leads term ${l.term}. ${l.commit} ${l.commit === 1 ? 'note' : 'notes'} safely agreed.` : 'No leader. They’re voting.';
        if (say.textContent !== text) say.textContent = text;
      };
    },
  };
};

const horn = (): Toy => {
  const g = G(); mesh(box(3.4, 1.3, 3), 'shade', [0, 0.65, 0], g); mesh(box(3.8, 0.25, 3.4), 'ink', [0, 1.35, 0], g); mesh(cyl(1.25, 1.25, 0.18, 40), 'ink', [-0.1, 1.58, 0.1], g);
  const label = mesh(cyl(0.45, 0.45, 0.2, 24), 'accent', [-0.1, 1.6, 0.1], g);
  const crank = G(); crank.position.set(1.75, 0.75, 0); g.add(crank); mesh(box(0.5, 0.14, 0.14), 'paper', [0.25, 0, 0], crank); mesh(box(0.14, 0.8, 0.14), 'paper', [0.5, 0.35, 0], crank); mesh(ball(0.17), 'accent', [0.62, 0.75, 0], crank);
  const bellGeo = lathe([[0.14, 0], [0.18, 1.2], [0.34, 2.4], [0.75, 3.4], [1.5, 4.2], [2.55, 4.7], [2.75, 4.72]]), h = G(); h.position.set(-0.9, 1.5, -0.8); h.rotation.set(0.75, 0, -0.25); g.add(h);
  const flare = mesh(bellGeo, 'accent', [0, 0, 0], h, { double: true, click: 'horn' });
  const bits = Array.from({ length: 12 }, (_, i) => mesh(i % 3 ? box(0.34, 0.34, 0.34) : ball(0.22), (['paper', 'moon', 'shade'] as const)[i % 3], [0, 0, 0], h, { flat: true }));
  let talk = 0;
  return {
    group: g, solid: 2.8, tall: 6.5,
    update(t, dt) {
      talk = Math.max(0, talk - dt); label.rotation.y = t * 2; crank.rotation.x = t * (talk ? 9 : 1.5);
      const s = 1 + Math.sin(t * (talk ? 22 : 3)) * (talk ? 0.06 : 0.015); flare.scale.set(s, 1, s);
      bits.forEach((b, i) => { const k = (t * 0.7 + i / 12) % 1; b.visible = talk > 0; b.position.set(Math.sin(i * 5 + k * 3) * k * 2, 4.2 + k * 5, Math.cos(i * 7) * k * 2); b.scale.setScalar(1 - k * 0.7); b.rotation.set(t * 3 + i, t * 2, 0); });
    },
    click: () => { talk = 1; note(180 + Math.random() * 200, 0.5, 0.12, 'sawtooth'); },
    panel(el) {
      el.innerHTML = `<p>Four real questions from the test set, with the SQL the model wrote and the rows that came back. These are recordings, not a live model.</p><div class="row">${questions.map((x, i) => `<button data-q="${i}">${esc(x.q)}</button>`).join('')}</div><div aria-live="polite" class="answer"></div>`;
      const out = el.querySelector('.answer')!; let timer = 0;
      button(el, '[data-q]', (b) => {
        const x = questions[+b.dataset.q!]; clearInterval(timer); talk = 2.4; let n = 0;
        out.innerHTML = '<pre></pre>'; const pre = out.querySelector('pre')!;
        timer = window.setInterval(() => {
          n += 6; pre.textContent = x.sql.slice(0, n); if (n % 24 === 0) note(240 + Math.random() * 160, 0.07, 0.05, 'square');
          if (n >= x.sql.length || !pre.isConnected) { clearInterval(timer); if (pre.isConnected) out.insertAdjacentHTML('beforeend', `<table>${x.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`); }
        }, 24);
      });
    },
  };
};

const printer = (api: Api): Toy => {
  const g = G(); mesh(box(4.4, 2.6, 2.8), 'shade', [0, 1.3, 0], g); mesh(cyl(1.4, 1.4, 4.4, 28), 'shade', [0, 2.6, 0], g, { rz: Math.PI / 2 }); mesh(box(3.2, 0.22, 0.5), 'ink', [0, 2.7, 1.32], g, { flat: true });
  mesh(box(4.8, 0.3, 3.2), 'ink', [0, 0.15, 0], g); for (const x of [-1.5, -0.9]) mesh(cyl(0.2, 0.2, 0.2), 'accent', [x, 1.5, 1.45], g, { rx: Math.PI / 2 });
  const lever = G(); lever.position.set(2.3, 1.6, 0); g.add(lever); mesh(cyl(0.09, 0.09, 1.7, 10), 'paper', [0.15, 0.85, 0], lever); const knob = mesh(ball(0.32), 'accent', [0.15, 1.75, 0], lever, { click: 'pull' });
  const b = board(256, 512), strip = new THREE.PlaneGeometry(2.6, 5.2, 1, 24), sheet = mesh(strip, 'paper', [0, 2.7, 1.5], g, { map: b.tex, flat: true }), base = strip.attributes.position.clone();
  let out = 0.35, goal = 0.35, pull = 0;
  const lines = (): [string, string][] => { const s = api.stats; return [['Hops', `${s.hops}`], ['Distance hopped', `${Math.round(s.metres)} m`], ['Places visited', `${s.visited.size} of ${api.placeCount()}`], ['Laughs caused', `${s.laughs}`], ['Stray files found', `${s.found} of ${s.total}`], ['Time on the moon', clock((performance.now() - s.start) / 1000)]]; };
  const draw = () => { b.g.fillStyle = '#fff'; b.g.fillRect(0, 0, 256, 512); b.g.fillStyle = '#000'; b.g.font = '700 26px "Anek Latin Variable", sans-serif'; b.g.fillText('ONE VISIT', 66, 50); b.g.font = '600 19px "Anek Latin Variable", sans-serif'; lines().forEach(([k, v], i) => { b.g.fillText(k, 16, 110 + i * 44); b.g.textAlign = 'right'; b.g.fillText(v, 240, 110 + i * 44); b.g.textAlign = 'left'; }); for (let x = 16; x < 240; x += 3 + ((x * 7) % 5)) b.g.fillRect(x, 400, 1 + ((x * 3) % 3), 60); b.tex.needsUpdate = true; };
  draw();
  const go = () => { draw(); out = 0; goal = 1; pull = 1; paperSound(); };
  return {
    group: g, solid: 2.9, tall: 5.5,
    update(t, dt) {
      out = THREE.MathUtils.damp(out, goal, 2.2, dt); pull = Math.max(0, pull - dt * 1.6); lever.rotation.x = Math.sin(pull * Math.PI) * 1.1; knob.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
      const p = strip.attributes.position; for (let i = 0; i < p.count; i++) { const k = (0.5 - base.getY(i) / 5.2) * out, a = k * 1.9; p.setXYZ(i, base.getX(i), 0.4 * Math.sin(a * 1.4) - Math.max(0, k - 0.35) * 3.3, 0.1 + 1.9 * Math.sin(Math.min(a, 1.5)) + Math.max(0, k - 0.7) * 1.6 + Math.sin(t * 2 + k * 6) * 0.05); }
      p.needsUpdate = true; strip.computeVertexNormals(); sheet.visible = out > 0.02;
    },
    click: go,
    panel(el) {
      el.innerHTML = `<p>It's been reading you, too. Pull the lever for a receipt of your visit.</p><div class="row"><button data-a>Print my visit</button></div><div aria-live="polite" class="answer"></div>`;
      button(el, '[data-a]', () => { go(); el.querySelector('.answer')!.innerHTML = `<table class="receipt"><caption>One visit to the moon</caption>${lines().map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}<tr><th scope="row">Total due</th><td>Nothing. Come back.</td></tr></table>`; });
    },
  };
};

const library = (): Toy => {
  const g = G();
  const book = (w: number, h: number, d: number, role: Role, at: number[], ry: number) => { const b = G(); b.position.set(at[0], at[1], at[2]); b.rotation.y = ry; g.add(b); mesh(box(w, h * 0.16, d), role, [0, h * 0.42, 0], b); mesh(box(w, h * 0.16, d), role, [0, -h * 0.42, 0], b); mesh(box(0.2, h, d), role, [-w / 2, 0, 0], b); mesh(box(w * 0.92, h * 0.7, d * 0.92), 'paper', [0.02, 0, 0], b); };
  ([[4, 0.9, 3, 'accent', 0.1], [3.7, 0.7, 2.8, 'shade', -0.25], [3.4, 1, 2.7, 'moon', 0.3], [3.5, 0.6, 2.5, 'accent', -0.1], [2.9, 0.8, 2.3, 'shade', 0.5]] as const).reduce((y, [w, h, d, r, ry]) => { book(w, h, d, r, [0, y + h / 2, -0.5], ry); return y + h; }, 0);
  const open = G(); open.position.set(0, 4.15, -0.4); open.rotation.x = 0.35; g.add(open);
  for (const s of [-1, 1]) { mesh(box(1.7, 0.14, 2.2), 'paper', [s * 0.82, 0.15, 0], open, { rz: s * 0.18 }); for (let i = 0; i < 5; i++) mesh(box(1.1, 0.05, 0.09), 'ink', [s * 0.85, 0.26, -0.75 + i * 0.36], open, { rz: s * 0.18, flat: true }); }
  const cards = [0, 1, 2, 3, 4].map((i) => {
    const a = (i / 5) * 6.283 + 0.5, c = G(); c.position.set(Math.sin(a) * 3.5, 5.2 + (i % 2) * 1.2, Math.cos(a) * 3.2); g.add(c);
    mesh(box(1.5, 0.95, 0.08), i === 4 ? 'shade' : 'paper', [0, 0, 0], c); mesh(box(1, 0.08, 0.1), 'ink', [0, 0.15, 0], c, { flat: true }); mesh(box(0.8, 0.08, 0.1), 'ink', [-0.1, -0.1, 0], c, { flat: true });
    const from = new THREE.Vector3(0, 4.5, -0.3), thread = i < 4 ? mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, from.clone().lerp(c.position, 0.5).add(new THREE.Vector3(0, 0.9, 0)), c.position.clone()]), 20, 0.06, 6), 'accent', [0, 0, 0], g, { flat: true }) : null;
    return { c, y: c.position.y, thread, i };
  });
  const claims = [
    ['Chandrahas made the builds 15 minutes faster.', 'Cut Jenkins builds from 45 to 30 minutes.'],
    ['Chandrahas helped more than 150 students.', 'Mentored 150+ students on process synchronization, virtual memory and file systems.'],
    ['Chandrahas has walked on the moon.', ''],
  ];
  return {
    group: g, solid: 2.7, tall: 7,
    update: (t) => cards.forEach((x) => { x.c.rotation.y = Math.sin(t * 0.8 + x.i) * 0.5; if (!x.thread) { x.c.position.y = x.y + Math.sin(t * 1.4) * 0.5; x.c.rotation.z = Math.sin(t) * 0.5; } }),
    panel(el) {
      el.innerHTML = `<p>Three claims. Pull the thread to see which ones the résumé backs up.</p>${claims.map(([c], i) => `<div class="claim"><p>${esc(c)}</p><button data-c="${i}" aria-label="Pull the thread: ${esc(c)}">Pull the thread</button><p class="proof" aria-live="polite"></p></div>`).join('')}`;
      button(el, '[data-c]', (b) => { const src = claims[+b.dataset.c!][1], p = b.nextElementSibling as HTMLElement; b.hidden = true; p.classList.toggle('no', !src); p.textContent = src ? `Found it: “${src}”` : 'The thread isn’t tied to anything. Not in the file.'; src ? chime(3) : note(140, 0.5, 0.15, 'sawtooth'); });
    },
  };
};

const shelf = (api: Api): Toy => {
  const g = G(); for (const x of [-2.9, 2.9]) mesh(box(0.35, 5.2, 1.5), 'ink', [x, 2.6, 0], g);
  for (const y of [0.5, 2.4, 4.3]) mesh(box(6.4, 0.24, 1.7), 'accent', [0, y, 0], g); mesh(box(6.6, 0.6, 0.2), 'shade', [0, 5.2, -0.6], g);
  const rows = Array.from({ length: api.stats.total }, (_, i) => { const s = makeStray(); s.group.position.set(-2 + (i % 4) * 1.35 + (i > 3 ? 0.6 : 0), i > 3 ? 0.6 : 2.5, 0.1); s.group.scale.setScalar(1.05); g.add(s.group); return s; });
  return {
    group: g, solid: 2.6, tall: 6.5,
    update: (t) => rows.forEach((r, i) => { r.group.visible = i < api.stats.home; r.walk(t * 0.5 + i, api.stats.home === rows.length ? 1 : 0.15); }),
    panel(el) {
      el.innerHTML = `<p>${api.stats.total} files are lost somewhere on this moon. Hop into one and it follows you. Bring them back here.</p><p class="say" aria-live="polite"></p>`; const say = el.querySelector('.say')!;
      return () => { const s = api.stats, text = s.home === s.total ? 'All home. The shelf is full.' : `${s.home} of ${s.total} home.${s.following ? ` ${s.following} following you.` : ''}`; if (say.textContent !== text) say.textContent = text; };
    },
  };
};

const quake = (api: Api): Toy => {
  const g = G(), b = board(1024, 160); mesh(box(6, 0.8, 3), 'shade', [0, 0.4, 0], g); for (const x of [-2.5, 2.5]) mesh(box(0.4, 2.8, 0.8), 'ink', [x, 2, -0.2], g);
  b.tex.wrapS = THREE.RepeatWrapping; const drum = mesh(new THREE.CylinderGeometry(1.25, 1.25, 4.4, 48, 1, true), 'paper', [0, 2.5, -0.2], g, { rz: Math.PI / 2, map: b.tex, flat: true });
  for (const x of [-2.22, 2.22]) mesh(cyl(1.35, 1.35, 0.14, 40), 'accent', [x, 2.5, -0.2], g, { rz: Math.PI / 2 });
  const arm = G(); arm.position.set(0, 1, 1.9); g.add(arm); mesh(cyl(0.07, 0.1, 2.1, 8), 'ink', [0, 0.85, -0.25], arm, { rx: -0.28 }); mesh(ball(0.3), 'accent', [0, 0, 0], arm); mesh(box(1, 0.5, 0.8), 'ink', [0, 0, 0.1], g).position.set(0, 0.9, 1.9);
  let x = 0, y = 80, acc = 0;
  return {
    group: g, solid: 3.1, tall: 5,
    update(t, dt) {
      acc += dt; const amp = Math.min(70, api.tremor() * 60 + Math.max(0, dt * 1000 - 17) * 1.6), n = 80 + Math.sin(t * 31) * amp + (Math.random() - 0.5) * (3 + amp * 0.5);
      arm.rotation.z = (80 - n) / 90; drum.rotation.x = -(x / 1024) * 6.283 + 1.2;
      if (acc < 0.033) return; acc = 0; const nx = x + 3;
      b.g.fillStyle = '#fff'; b.g.fillRect(nx, 0, 60, 160); if (nx + 60 > 1024) b.g.fillRect(0, 0, nx + 60 - 1024, 160); b.g.fillStyle = 'rgba(0,0,0,.25)'; if (nx % 48 < 3) b.g.fillRect(nx, 0, 1, 160);
      b.g.lineWidth = 3; b.g.beginPath(); b.g.moveTo(x, y); b.g.lineTo(nx, n); b.g.stroke(); y = n; x = nx >= 1024 ? 0 : nx; b.tex.needsUpdate = true;
    },
    panel(el) {
      el.innerHTML = `<p>The needle is measuring this page as you use it. Hop around, or make the moon laugh.</p><dl><div><dt>Frames per second</dt><dd></dd></div><div><dt>Slowest recent frame</dt><dd></dd></div><div><dt>Hops so far</dt><dd></dd></div></dl>`; const d = el.querySelectorAll('dd');
      return () => { const f = api.frames; if (!f.length) return; d[0].textContent = `${Math.round(1000 / (f.reduce((a, c) => a + c, 0) / f.length))}`; d[1].textContent = `${Math.round(Math.max(...f))} ms`; d[2].textContent = `${api.stats.hops}`; };
    },
  };
};

const lighthouse = (): Toy => {
  const g = G(); for (let i = 0; i < 5; i++) mesh(cyl(1.75 - i * 0.2, 1.95 - i * 0.2, 1.6, 32), i % 2 ? 'shade' : 'paper', [0, 0.8 + i * 1.6, 0], g);
  mesh(cyl(1.5, 1.2, 0.3, 32), 'ink', [0, 8.1, 0], g); mesh(cyl(0.8, 0.8, 1.3, 20), 'accent', [0, 8.9, 0], g, { flat: true }); mesh(new THREE.ConeGeometry(1.25, 1.2, 24), 'shade', [0, 10.1, 0], g);
  const beam = G(); beam.position.y = 8.9; g.add(beam); for (const s of [-1, 1]) { const c = new THREE.ConeGeometry(1.3, 13, 20, 1, true); c.translate(0, -6.5, 0); mesh(c, 'accent', [0, 0, 0], beam, { rz: s * 1.52, flat: true, double: true }); }
  const ok = inkMat({ role: 'accent', flat: true }), bad = inkMat({ role: 'paper', flat: true }), off = inkMat({ role: 'ink', flat: true });
  const wins = Array.from({ length: 6 }, (_, i) => { const a = (i % 3 - 1) * 0.62, y = i < 3 ? 2.4 : 5, r = 1.93 - (y / 8) * 1.02; return mesh(box(0.55, 0.8, 0.3), 'accent', [Math.sin(a) * r, y, Math.cos(a) * r], g, { ry: a, click: `win${i}` }); });
  let hot = -1, since = 0, msg = ''; let paint = () => {};
  const alarm = () => { hot = Math.floor(Math.random() * 6); since = performance.now(); msg = ''; for (let i = 0; i < 6; i++) note(i % 2 ? 880 : 660, 0.14, 0.12, 'square', i * 0.16); paint(); };
  const hit = (i: number) => { if (hot < 0) return; if (i === hot) { msg = `Found in ${((performance.now() - since) / 1000).toFixed(1)} seconds. Go back to bed.`; hot = -1; chime(4); } else { msg = 'Not that one. Keep looking.'; thud(); } paint(); };
  return {
    group: g, solid: 2.4, tall: 11.5,
    update(t) { beam.rotation.y = t * (hot >= 0 ? 4 : 0.7); wins.forEach((w, i) => { w.material = i === hot ? (Math.floor(t * 6) % 2 ? bad : off) : ok; }); },
    click: (n) => (hot < 0 ? alarm() : hit(+n.slice(3))),
    panel(el) {
      el.innerHTML = `<p>It's 3 am and something's broken. How fast can you find the window that's blinking?</p><div class="row"><button data-a>Set off the alarm</button></div><div class="windows">${[3, 4, 5, 0, 1, 2].map((i) => `<button data-w="${i}" disabled></button>`).join('')}</div><p class="say" aria-live="polite"></p>`;
      button(el, '[data-a]', alarm); button(el, '[data-w]', (b) => hit(+b.dataset.w!));
      paint = () => { el.querySelectorAll<HTMLButtonElement>('[data-w]').forEach((b, k) => { const i = +b.dataset.w!; b.disabled = hot < 0; b.classList.toggle('hot', i === hot); b.setAttribute('aria-label', `Window ${k + 1}${i === hot ? ', blinking' : ''}`); }); el.querySelector('.say')!.textContent = msg; };
      paint();
    },
  };
};

const table = (): Toy => {
  const g = G(), d = new Diners(5); d.reset(false); mesh(cyl(2.3, 2.3, 0.28, 40), 'accent', [0, 1.5, 0], g); mesh(cyl(0.4, 0.9, 1.4), 'ink', [0, 0.7, 0], g); mesh(ball(0.75), 'moon', [0, 1.7, 0], g).scale.y = 0.6;
  const at = (a: number, r: number, y: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r), W = 6.283 / 5;
  const guests = d.hares.map((_, i) => { const h = G(); h.position.copy(at(i * W, 3.2, 0)); h.rotation.y = i * W + Math.PI; g.add(h); mesh(ball(0.6), 'paper', [0, 0.85, 0], h).scale.y = 1.25; mesh(ball(0.42), 'paper', [0, 1.95, 0.1], h); for (const x of [-0.15, 0.15]) mesh(ball(0.06), 'ink', [x, 2, 0.48], h, { flat: true }); const ears = [-0.17, 0.17].map((x) => { const e = G(); e.position.set(x, 2.25, 0); h.add(e); mesh(ball(0.13), 'paper', [0, 0.42, 0], e).scale.set(1, 4, 0.6); return e; }); const bowl = mesh(cyl(0.42, 0.25, 0.25), 'shade', [0, 0, 0], g); bowl.position.copy(at(i * W, 1.65, 1.76)); return { h, ears }; });
  const forks = d.forks.map(() => mesh(cyl(0.05, 0.07, 1.1, 8), 'ink', [0, 1.75, 0], g, { flat: true })), aim = new THREE.Vector3(); let said = false;
  return {
    group: g, solid: 3.7, tall: 5,
    update(t, dt, near) {
      d.tick(Math.min(dt, 0.05));
      forks.forEach((f, i) => { const o = d.forks[i]; if (o === null) { aim.copy(at((i - 0.5) * W, 1.45, 1.78)); f.rotation.set(Math.PI / 2, 0, -(i - 0.5) * W, 'YXZ'); f.rotation.set(Math.PI / 2, (i - 0.5) * W, 0, 'YXZ'); } else { const side = i === o ? -0.17 : 0.17; aim.copy(at(o * W + side, 2.55, 1.95 + (d.hares[o].state === 'eating' ? Math.abs(Math.sin(t * 9)) * 0.4 : 0))); f.rotation.set(0.3, o * W, side * 2, 'YXZ'); } f.position.lerp(aim, 1 - Math.exp(-dt * 9)); });
      guests.forEach((x, i) => { const s = d.hares[i].state; x.h.position.y = s === 'eating' ? Math.abs(Math.sin(t * 9 + i)) * 0.16 : 0; x.h.rotation.z = d.stuck ? Math.sin(t * 28 + i) * 0.05 : 0; x.ears.forEach((e, k) => { e.rotation.x = THREE.MathUtils.damp(e.rotation.x, d.stuck ? -1.5 : s === 'eating' ? 0.15 : -0.35, 6, dt); e.rotation.z = (k ? -1 : 1) * 0.15; }); });
      if (d.stuck && !said) { said = true; if (near) note(130, 0.7, 0.15, 'sawtooth'); } else if (!d.stuck) said = false;
    },
    panel(el) {
      el.innerHTML = `<p>Five hares, five chopsticks. Each needs two to eat. This is the oldest puzzle in operating systems.</p><p class="say" aria-live="polite"></p><div class="row"><button data-o="0">Everyone grabs their left first</button><button data-o="1">Take the lower number first</button></div>`;
      button(el, '[data-o]', (b) => { d.reset(b.dataset.o === '1'); chime(2); }); const say = el.querySelector('.say')!;
      return () => { const n = d.hares.reduce((a, h) => a + h.meals, 0), text = d.stuck ? 'Deadlock. Everyone holds one chopstick and waits forever for another.' : d.ordered ? `Nobody can get stuck now. ${n} ${n === 1 ? 'meal' : 'meals'} eaten.` : 'So far, so good...'; if (say.textContent !== text) say.textContent = text; };
    },
  };
};

const bellToy = (): Toy => {
  const g = G(); for (const x of [-2, 2]) { mesh(box(0.35, 5.4, 0.35), 'ink', [x, 2.7, 0], g); mesh(box(0.9, 0.3, 1.8), 'shade', [x, 0.15, 0], g); } mesh(box(4.9, 0.4, 0.5), 'ink', [0, 5.4, 0], g);
  const s = G(); s.position.y = 5.2; g.add(s); mesh(lathe([[0, -0.3], [0.5, -0.4], [0.8, -1], [0.95, -1.9], [1.5, -2.6], [1.55, -2.75], [1.3, -2.75]]), 'accent', [0, 0, 0], s, { double: true, click: 'bell' }); const tongue = mesh(ball(0.3), 'ink', [0, -2.85, 0], s);
  const flags = [-2, 2].map((x) => { const f = G(); f.position.set(x, 5.6, 0); g.add(f); mesh(cyl(0.06, 0.06, 1.8, 8), 'ink', [0, 0.9, 0], f); mesh(box(1.1, 0.7, 0.06), 'shade', [0.6 * Math.sign(x), 1.4, 0], f, { flat: true }); return f; });
  let held = false, heard = 0, swing = 0, alarm = false; const flip = () => { held = !held; if (!held) heard = 3; };
  return {
    group: g, solid: 0.9, tall: 8,
    update(t, dt, near) {
      heard += dt; if (!held && heard > 3) { heard = 0; swing = 1; if (near) ding(); }
      swing = Math.max(0, swing - dt * 0.35); s.rotation.z = Math.sin(t * 5) * swing * 0.5; tongue.position.x = -s.rotation.z * 1.4;
      const now = heard > 6; if (now && !alarm && near) for (let i = 0; i < 4; i++) note(i % 2 ? 700 : 930, 0.16, 0.1, 'square', i * 0.18); alarm = now;
      flags.forEach((f, i) => { f.rotation.x = THREE.MathUtils.damp(f.rotation.x, alarm ? Math.sin(t * 8 + i) * 0.25 : 1.9, 7, dt); });
    },
    click: flip,
    panel(el) {
      el.innerHTML = `<p>The alarm here goes off when things go <em>quiet</em>. Hold the bell still and wait.</p><p class="say" aria-live="polite"></p><div class="row"><button data-a>Hold the bell still</button></div>`; const say = el.querySelector('.say')!, b = el.querySelector('button')!;
      b.addEventListener('click', flip); return () => { b.textContent = held ? 'Let it ring' : 'Hold the bell still'; const text = alarm ? 'Nothing heard for 6 seconds. Raising the flags!' : held ? 'Quiet. Too quiet...' : 'All is well. The bell is ringing.'; if (say.textContent !== text) say.textContent = text; };
    },
  };
};

const flagsToy = (): Toy => {
  const g = G(), cloth = ([['shade', -2.6, 5.4, 0.6], ['accent', -0.9, 6.8, -0.9], ['moon', 1, 6.1, 0.7], ['shade', 2.6, 4.8, -0.6]] as const).map(([role, x, h, z], i) => {
    mesh(cyl(0.09, 0.13, h, 10), 'ink', [x, h / 2, z], g); mesh(ball(0.22), 'accent', [x, h + 0.1, z], g); const b = board(256, 160); b.g.lineWidth = 16;
    if (i === 0) { b.g.beginPath(); b.g.arc(128, 80, 44, 0, 7); b.g.stroke(); } if (i === 1) for (const k of [40, 80, 120]) b.g.fillRect(24, k - 7, 208, 14); if (i === 2) { b.g.beginPath(); b.g.arc(120, 80, 48, 0, 7); b.g.fill(); b.g.fillStyle = '#fff'; b.g.beginPath(); b.g.arc(144, 68, 42, 0, 7); b.g.fill(); } if (i === 3) for (let k = 0; k < 8; k++) if (k % 2) b.g.fillRect((k % 4) * 64, Math.floor(k / 4) * 80, 64, 80);
    const geo = new THREE.PlaneGeometry(2.7, 1.6, 14, 1); geo.translate(1.35, 0, 0); mesh(geo, role, [x + 0.08, h - 0.95, z], g, { map: b.tex, flat: true, ry: -0.4 }); return geo;
  });
  mesh(ball(1.6), 'shade', [0, -0.3, 0], g).scale.set(2.3, 0.45, 1.3);
  return { group: g, solid: 0, tall: 8, update: (t) => cloth.forEach((c, i) => { const p = c.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 2.4 - t * 5 + i * 2) * 0.13 * p.getX(k)); p.needsUpdate = true; c.computeVertexNormals(); }) };
};

const balloon = (api: Api): Toy => {
  const g = G(), b = G(); g.add(b); for (let i = 0; i < 12; i++) mesh(new THREE.SphereGeometry(2.7, 5, 24, (i / 12) * 6.2832, 6.2832 / 12), i % 2 ? 'accent' : 'paper', [0, 6.4, 0], b, { click: 'ride' }).scale.y = 1.12;
  mesh(cyl(1, 0.62, 0.9, 24), 'shade', [0, 3.3, 0], b); mesh(box(1.5, 1.1, 1.5), 'moon', [0, 1.1, 0], b); mesh(box(1.7, 0.2, 1.7), 'ink', [0, 1.68, 0], b); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mesh(cyl(0.035, 0.035, 1.6, 6), 'ink', [x * 0.68, 2.4, z * 0.68], b, { flat: true });
  mesh(cyl(0.3, 0.4, 0.4, 12), 'ink', [2.6, 0.2, 1], g);
  return { group: g, solid: 1.4, tall: 9.8, update: (t) => { b.position.set(Math.sin(t * 0.6) * 0.35, 0.5 + Math.sin(t * 0.9) * 0.4, Math.cos(t * 0.5) * 0.3); b.rotation.set(Math.sin(t * 0.7) * 0.04, t * 0.12, Math.cos(t * 0.6) * 0.05); }, click: () => api.orbit(),
    panel: (el) => { el.innerHTML = `<div class="row"><button>Go up in the balloon</button></div>`; button(el, 'button', () => api.orbit()); } };
};

const postbox = (): Toy => {
  const g = G(); mesh(cyl(1.15, 1.15, 0.5, 32), 'ink', [0, 0.25, 0], g); mesh(cyl(1, 1, 3.6, 32), 'shade', [0, 2.2, 0], g, { click: 'post' }); mesh(cyl(1.2, 1.2, 0.3, 32), 'accent', [0, 4.05, 0], g); mesh(ball(1.05), 'shade', [0, 4.15, 0], g).scale.y = 0.5; mesh(box(1.1, 0.2, 0.3), 'ink', [0, 3.3, 0.95], g, { flat: true }); mesh(box(0.8, 0.9, 0.16), 'paper', [0, 2.3, 0.98], g);
  const e = G(); g.add(e); mesh(box(1.1, 0.72, 0.08), 'paper', [0, 0, 0], e); for (const s of [-1, 1]) mesh(box(0.66, 0.05, 0.1), 'ink', [s * 0.24, 0.14, 0], e, { rz: s * 0.6, flat: true }); mesh(ball(0.1), 'accent', [0, 0, 0.05], e, { flat: true });
  const wings = [-1, 1].map((s) => { const w = G(); w.position.x = s * 0.55; e.add(w); mesh(ball(0.5), 'paper', [s * 0.45, 0.1, 0], w).scale.set(1, 0.5, 0.12); return w; });
  return { group: g, solid: 1.8, tall: 6, update: (t) => { const a = t * 0.8; e.position.set(Math.sin(a) * 2.6, 4 + Math.sin(t * 1.7) * 0.6, Math.cos(a) * 2.6); e.rotation.y = a + Math.PI / 2; wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 16) * 0.8 * (i ? 1 : -1); }); }, click: () => { thud(); paperSound(); } };
};

const teapot = (): Toy => {
  const g = G(); mesh(new TeapotGeometry(2, 10), 'accent', [0, 2.2, 0], g, { click: 'pot' }); mesh(cyl(3, 2.6, 0.25, 40), 'paper', [0, 0.12, 0], g);
  const steam = Array.from({ length: 6 }, () => mesh(ball(0.4), 'paper', [0, 0, 0], g)); return { group: g, solid: 3, tall: 6, update: (t) => steam.forEach((s, i) => { const k = (t * 0.35 + i / 6) % 1; s.position.set(3.4 + Math.sin(k * 8 + i) * 0.4, 3.6 + k * 4, 0); s.scale.setScalar(Math.sin(k * Math.PI) * 1.2 + 0.01); }), click: () => { puff(1800, 0.8, 0.2); note(1200, 0.8, 0.06, 'sine'); } };
};
const cactus = (): Toy => {
  const g = G(), b = G(); g.add(b); const cap = (r: number, h: number) => new THREE.CapsuleGeometry(r, h, 8, 20); mesh(cap(1, 3), 'accent', [0, 2.6, 0], b, { click: 'sing' }); mesh(cap(0.45, 1.2), 'accent', [1.5, 3, 0], b); mesh(cap(0.42, 0.7), 'accent', [1.1, 2.4, 0], b, { rz: 1.57 }); mesh(cap(0.4, 0.9), 'accent', [-1.4, 3.6, 0], b); mesh(cap(0.38, 0.6), 'accent', [-1, 3.1, 0], b, { rz: 1.57 }); mesh(ball(0.5), 'shade', [0, 5.2, 0], b);
  for (const x of [-0.35, 0.35]) mesh(ball(0.12), 'ink', [x, 3.6, 0.95], b, { flat: true }); const m = mesh(ball(0.26), 'ink', [0, 3, 0.95], b, { flat: true }); let sing = 0;
  return { group: g, solid: 2, tall: 6.2, update: (t, dt) => { sing = Math.max(0, sing - dt); b.rotation.z = Math.sin(t * (sing ? 8 : 1.4)) * (sing ? 0.14 : 0.03); m.scale.y = sing ? 1 + Math.sin(t * 20) * 0.6 : 0.4; }, click: () => { sing = 1.4; chime(5, 330); } };
};

export const TOYS: Record<Kind, (api: Api) => Toy> = { lanterns, horn, printer, library, shelf, quake, lighthouse, table, bell: bellToy, flags: flagsToy, balloon, postbox, teapot, cactus };
