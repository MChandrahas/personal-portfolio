// A small, real Raft: elections, log replication and majority commit, slowed down so you can watch it.
type Entry = { term: number; val: string };
export type Node = { id: number; alive: boolean; role: 'follower' | 'candidate' | 'leader'; term: number; voted: number | null; votes: Set<number>; timer: number; log: Entry[]; commit: number; match: number[] };
export type Msg = { from: number; to: number; kind: 'ask' | 'vote' | 'beat' | 'ack'; term: number; at: number; dur: number; ok?: boolean; log?: Entry[]; commit?: number; len?: number };

export class Raft {
  nodes: Node[]; msgs: Msg[] = []; split = false;
  private rnd: () => number;
  constructor(n = 5, rnd: () => number = Math.random) {
    this.rnd = rnd;
    this.nodes = Array.from({ length: n }, (_, id) => ({ id, alive: true, role: 'follower', term: 0, voted: null, votes: new Set(), timer: 0, log: [], commit: 0, match: [] }));
    for (const x of this.nodes) x.timer = this.wait();
  }
  private wait() { return 2.4 + this.rnd() * 2.6; }
  private get quorum() { return Math.floor(this.nodes.length / 2) + 1; }
  /** With the bridge cut, the first two nodes can't reach the rest. */
  reach(a: number, b: number) { return !this.split || a < 2 === b < 2; }
  leader() { return this.nodes.filter((n) => n.alive && n.role === 'leader').sort((a, b) => b.term - a.term)[0]; }
  private send(m: Omit<Msg, 'at' | 'dur'>) { this.msgs.push({ ...m, at: 0, dur: 0.35 + this.rnd() * 0.25 }); }
  private others(id: number) { return this.nodes.filter((n) => n.id !== id); }
  private down(n: Node, term: number) { if (term > n.term) { n.term = term; n.voted = null; } n.role = 'follower'; }

  toggle(id: number) {
    const n = this.nodes[id]; n.alive = !n.alive;
    // Term, vote and log are on disk, so they survive. Everything else is forgotten.
    n.role = 'follower'; n.votes.clear(); n.commit = 0; n.timer = this.wait();
    this.msgs = this.msgs.filter((m) => m.from !== id && m.to !== id);
  }
  write(val: string) { const l = this.leader(); if (l) { l.log.push({ term: l.term, val }); l.match[l.id] = l.log.length; l.timer = 0; } return !!l; }

  tick(dt: number) {
    for (const n of this.nodes) {
      if (!n.alive) continue;
      n.timer -= dt;
      if (n.timer > 0) continue;
      if (n.role === 'leader') {
        n.timer = 0.9;
        for (const o of this.others(n.id)) this.send({ from: n.id, to: o.id, kind: 'beat', term: n.term, log: n.log.slice(), commit: n.commit });
      } else {
        n.role = 'candidate'; n.term++; n.voted = n.id; n.votes = new Set([n.id]); n.timer = this.wait();
        for (const o of this.others(n.id)) this.send({ from: n.id, to: o.id, kind: 'ask', term: n.term, log: n.log.slice() });
      }
    }
    const due: Msg[] = [];
    this.msgs = this.msgs.filter((m) => { m.at += dt / m.dur; if (!this.reach(m.from, m.to)) return m.at < 0.5; if (m.at >= 1) due.push(m); return m.at < 1; });
    for (const m of due) if (this.nodes[m.to].alive) this.receive(this.nodes[m.to], m);
  }

  private receive(n: Node, m: Msg) {
    if (m.term > n.term) this.down(n, m.term);
    if (m.kind === 'ask') {
      const last = (l: Entry[]) => l[l.length - 1]?.term ?? 0;
      const fresh = last(m.log!) > last(n.log) || (last(m.log!) === last(n.log) && m.log!.length >= n.log.length);
      const ok = m.term === n.term && (n.voted === null || n.voted === m.from) && fresh;
      if (ok) { n.voted = m.from; n.timer = this.wait(); }
      this.send({ from: n.id, to: m.from, kind: 'vote', term: n.term, ok });
    } else if (m.kind === 'vote') {
      if (n.role !== 'candidate' || m.term !== n.term || !m.ok) return;
      n.votes.add(m.from);
      if (n.votes.size >= this.quorum) { n.role = 'leader'; n.match = this.nodes.map(() => 0); n.match[n.id] = n.log.length; n.timer = 0; }
    } else if (m.kind === 'beat') {
      if (m.term < n.term) { this.send({ from: n.id, to: m.from, kind: 'ack', term: n.term, len: 0 }); return; }
      n.role = 'follower'; n.timer = this.wait();
      // The leader sends its whole log, so the only wrong move is letting a late, shorter copy erase newer entries.
      const same = m.log!.every((e, i) => n.log[i]?.term === e.term);
      if (!same) n.log = m.log!.slice();
      n.commit = Math.max(n.commit, Math.min(m.commit!, m.log!.length));
      this.send({ from: n.id, to: m.from, kind: 'ack', term: n.term, len: m.log!.length });
    } else if (n.role === 'leader' && m.term === n.term) {
      n.match[m.from] = Math.max(n.match[m.from] ?? 0, m.len!);
      const safe = [...n.match].map((x) => x ?? 0).sort((a, b) => b - a)[this.quorum - 1];
      if (safe > n.commit && n.log[safe - 1].term === n.term) n.commit = safe;
    }
  }
}
