/** Works out the server's clock from round trips, trusting the quickest ones: they have the least room for error. */
export class Clock {
  private seen: { trip: number; off: number }[] = []; /** Server time minus ours, ms. */ offset = 0; /** Best round trip, ms. */ trip = Infinity;
  constructor(readonly local: () => number = () => performance.now()) {}
  now() { return this.local() + this.offset; }
  pong(sentAt: number, serverNow: number) {
    const got = this.local(), trip = got - sentAt; if (!(trip >= 0) || trip > 5000) return; this.seen.push({ trip, off: serverNow - (sentAt + got) / 2 }); if (this.seen.length > 12) this.seen.shift();
    const best = this.seen.reduce((a, b) => b.trip < a.trip ? b : a); this.trip = best.trip; this.offset = best.off;
  }
  get ready() { return this.seen.length >= 3; }
}
