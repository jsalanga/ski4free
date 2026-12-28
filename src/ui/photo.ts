// Photo mode: the run stands still, the view circles the rider, and the picture can be kept.
const CSS = `#photo{position:fixed;inset:0;z-index:30;touch-action:none;cursor:grab;font-family:inherit;user-select:none;-webkit-user-select:none}#photo:active{cursor:grabbing}
#photo div{position:absolute;left:50%;bottom:max(22px,env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:10px;padding:10px 14px;background:rgba(13,27,58,.86);color:#fff6ea;max-width:94vw;box-sizing:border-box}
#photo p{margin:0 6px;font:600 15px system-ui,sans-serif}#photo button{font:800 16px system-ui,sans-serif;border:0;padding:12px 18px;min-height:44px;background:#172a55;color:#fff6ea;cursor:pointer}#photo button.go{background:#ff4b2e}#photo button:focus-visible{outline:3px solid #ffc22e;outline-offset:2px}`;
export interface PhotoView { /** Around the rider, radians. */ yaw: number; /** Up from level, radians. */ rise: number; /** Metres. */ far: number }
export class Photo {
  readonly el = document.createElement('div'); private touches = new Map<number, [number, number]>(); private pinch = 0;
  constructor(readonly v: PhotoView, readonly save: () => Promise<boolean>, readonly close: () => void) {
    const e = this.el, bar = document.createElement('div'), t = document.createElement('p'), s = document.createElement('button'), d = document.createElement('button'), css = document.createElement('style'); e.id = 'photo'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'Photo mode'); css.textContent = CSS;
    t.textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to look around, pinch to zoom' : 'Drag to look around, scroll to zoom'; t.setAttribute('role', 'status'); s.textContent = 'Save picture'; s.className = 'go'; d.textContent = 'Done'; bar.append(t, s, d); e.append(css, bar);
    s.onclick = async () => { s.disabled = true; const ok = await this.save().catch(() => false); t.textContent = ok ? 'Saved to your downloads' : 'The picture could not be saved'; s.disabled = false; s.focus(); }; d.onclick = () => this.close();
    const turn = (x: number, y: number) => { v.yaw -= x * 0.006; v.rise = Math.max(-0.12, Math.min(1.35, v.rise + y * 0.005)); }, zoom = (k: number) => { v.far = Math.max(1.6, Math.min(40, v.far * k)); };
    e.addEventListener('pointerdown', q => { if (bar.contains(q.target as Node)) return; e.setPointerCapture(q.pointerId); this.touches.set(q.pointerId, [q.clientX, q.clientY]); this.pinch = 0; });
    e.addEventListener('pointermove', q => { const p = this.touches.get(q.pointerId); if (!p) return; if (this.touches.size === 1) turn(q.clientX - p[0], q.clientY - p[1]); this.touches.set(q.pointerId, [q.clientX, q.clientY]); if (this.touches.size === 2) { const [a, b] = [...this.touches.values()], w = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.pinch) zoom(this.pinch / Math.max(w, 1)); this.pinch = w; } });
    for (const n of ['pointerup', 'pointercancel'] as const) e.addEventListener(n, q => { this.touches.delete(q.pointerId); this.pinch = 0; }); e.addEventListener('wheel', q => { q.preventDefault(); zoom(Math.exp(Math.max(-1, Math.min(1, q.deltaY / 400)))); }, { passive: false });
    e.addEventListener('keydown', q => { q.stopPropagation(); const k = q.key; if (k === 'Escape') this.close(); else if (k === 'ArrowLeft') turn(-20, 0); else if (k === 'ArrowRight') turn(20, 0); else if (k === 'ArrowUp') turn(0, 16); else if (k === 'ArrowDown') turn(0, -16); else if (k === '+' || k === '=') zoom(0.9); else if (k === '-') zoom(1.1); });
    document.body.append(e); s.focus();
  }
  dispose() { this.el.remove(); }
}
