import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Raft } from '../src/toys/raft.ts';
import { Diners } from '../src/toys/diners.ts';
import { problems, safeUrl, type Content } from '../src/content.ts';
import { plainHtml } from '../src/plain.ts';

const content: Content = JSON.parse(readFileSync(new URL('../content/content.json', import.meta.url), 'utf8'));
const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

test('raft: one leader per term, and committed entries never change, through crashes and splits', () => {
  let commits = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const rnd = seeded(seed), r = new Raft(5, rnd), leaders = new Map<number, number>(), done: string[] = [];
    for (let i = 0; i < 6000; i++) {
      if (rnd() < 0.004) r.toggle(Math.floor(rnd() * 5));
      if (rnd() < 0.002) r.split = !r.split;
      if (rnd() < 0.02) r.write(`v${i}`);
      r.tick(0.05);
      for (const n of r.nodes) {
        if (n.alive && n.role === 'leader') { assert.equal(leaders.get(n.term) ?? n.id, n.id, `seed ${seed}: two leaders in term ${n.term}`); leaders.set(n.term, n.id); }
        for (let k = 0; k < n.commit; k++) { const e = `${n.log[k].term}:${n.log[k].val}`; assert.equal(done[k] ?? e, e, `seed ${seed}: entry ${k} changed`); done[k] = e; }
      }
    }
    commits += done.length;
  }
  assert.ok(commits > 1000, `only ${commits} commits, so the test proved little`);
});

test('raft: a cut-off minority cannot commit', () => {
  const r = new Raft(5, seeded(3)); for (let i = 0; i < 400 && !(r.leader()?.id! < 2); i++) { r.tick(0.05); const l = r.leader(); if (l && l.id >= 2) { r.toggle(l.id); r.toggle(l.id); } }
  assert.ok(r.leader()!.id < 2); r.split = true; const before = r.leader()!.commit, old = r.leader()!;
  r.write('lost'); for (let i = 0; i < 100; i++) r.tick(0.05);
  assert.equal(old.commit, before);
});

test('greedy hares deadlock, ordered hares all eat', () => {
  const d = new Diners(5, seeded(1)); d.reset(false);
  let stuck = false; for (let i = 0; i < 4000 && !stuck; i++) { d.tick(0.05); stuck = d.stuck; }
  assert.ok(stuck);
  d.reset(true); for (let i = 0; i < 4000; i++) { d.tick(0.05); assert.ok(!d.stuck); }
  assert.ok(d.hares.every((h) => h.meals > 5));
});

test('content is valid and its pictures exist', () => {
  assert.deepEqual(problems(content), []);
  for (const p of content.places) for (const m of p.media) for (const f of [m.src, m.poster]) if (f?.startsWith('/')) assert.ok(existsSync(new URL(`../public${f}`, import.meta.url)), f);
});

test('text and links from the portal cannot inject code', () => {
  const c = structuredClone(content);
  c.places[0].title = '<img src=x onerror=alert(1)>'; c.places[0].links = [{ label: '"><script>', url: 'javascript:alert(1)' }];
  const html = plainHtml(c);
  assert.ok(!/<img src=x|<script|javascript:/i.test(html));
  assert.equal(safeUrl(' JavaScript:alert(1)'), '#'); assert.equal(safeUrl('//evil.example'), '#');
  assert.ok(problems(c).some((p) => p.includes('should start with')));
});
