// The dining philosophers, with hares. Fork i sits to the left of hare i.
export type Hare = { state: 'thinking' | 'hungry' | 'eating'; held: number[]; t: number; meals: number };
export class Diners {
  hares: Hare[]; forks: (number | null)[]; ordered = false;
  private rnd: () => number;
  constructor(n = 5, rnd: () => number = Math.random) {
    this.rnd = rnd;
    this.forks = Array(n).fill(null);
    this.hares = Array.from({ length: n }, () => ({ state: 'thinking', held: [], t: 1, meals: 0 }));
  }
  reset(ordered: boolean) {
    this.ordered = ordered; this.forks.fill(null);
    for (const h of this.hares) Object.assign(h, { state: 'thinking', held: [], t: 0.8, meals: 0 });
  }
  /** Greedy hares reach left first. Polite ones always take the lower-numbered fork first, so no circle can form. */
  wants(i: number) { const a = i, b = (i + 1) % this.hares.length; return this.ordered && b < a ? [b, a] : [a, b]; }
  get stuck() { return this.hares.every((h, i) => h.state === 'hungry' && h.held.length === 1 && this.forks[this.wants(i)[1]] !== null); }
  tick(dt: number) {
    this.hares.forEach((h, i) => {
      h.t -= dt;
      if (h.t > 0) return;
      if (h.state === 'thinking') { h.state = 'hungry'; h.t = 0; }
      if (h.state === 'hungry') {
        const next = this.wants(i)[h.held.length];
        if (this.forks[next] !== null) return;
        this.forks[next] = i; h.held.push(next); h.t = 0.7;
        if (h.held.length === 2) { h.state = 'eating'; h.t = 1.2 + this.rnd(); h.meals++; }
      } else if (h.state === 'eating') {
        for (const f of h.held) this.forks[f] = null;
        h.held = []; h.state = 'thinking'; h.t = 0.6 + this.rnd() * 1.5;
      }
    });
  }
}
