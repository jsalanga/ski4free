/** The touch Tuck button: a tap switches tucking on or off, so the thumb is free to jump. In the air the same button is held for a front flip. */
export class TuckLatch {
  on = false; flip = false;
  press(air: boolean) { if (air) this.flip = true; else this.on = !this.on; }
  lift() { this.flip = false; }
  off() { this.on = this.flip = false; }
}
