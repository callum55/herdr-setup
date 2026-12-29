// Teddy in the sidebar's corner. He plays one random clip, one time, then sits still for two minutes. Only time
// with Herdr in front counts, so he does not start as soon as you come back to it.
// The GIFs share one canvas and all start and end sitting (see update.js), so the change from clip to still
// picture does not show.
import { View, div, image } from "gpui-kit";
import { checking, settings, window } from "herdr";
import { CLIPS } from "./clips.js"; // each clip's length in ms

const SIT = 120000, TICK = 500;
const COVER = 2000; // the still picture stays this long under a new clip while it loads; clips sit for 2300 first
const SPARE = 3000; // for a clip that loads slowly; its last frame is the sitting one
const MAX = 237; // the clips' widest; a narrower sidebar gets a smaller Teddy, not a cut one

export default class Teddy extends View {
  init(_props, cx) {
    this.last = localStorage.getItem("clip"); // so a restart does not repeat it
    this.clip = null; // the one playing
    this.time = 0; // how long he has played it, or sat still
    this.seen = Date.now();
    this.covered = false;
    if (!checking()) cx.timer.every(TICK, cx => this.tick(cx));
  }

  // Redraws only when the picture changes. Herdr freezes clips while another app is in front, so he plays
  // only in the active window, and sits down when it stops being active.
  tick(cx) {
    const now = Date.now(), active = !!window()?.active && window()?.visible !== false;
    const passed = now - this.seen;
    this.seen = now;
    if (this.clip) {
      this.time += Math.max(0, passed);
      if (!active || this.time >= CLIPS[this.clip] + SPARE) this.sit();
      else if (this.covered && this.time >= COVER) this.covered = false;
      else return;
    } else {
      // A long gap is the laptop asleep, not Teddy sitting.
      if (active) this.time += Math.min(Math.max(0, passed), 2 * TICK);
      if (!active || this.time < SIT) return;
      this.play();
    }
    cx.notify();
  }

  sit() {
    this.clip = null;
    this.time = 0;
  }

  // Any clip but the last one.
  play() {
    const others = Object.keys(CLIPS).filter(c => c !== this.last);
    this.clip = this.last = others[Math.floor(Math.random() * others.length)];
    this.time = 0;
    this.covered = true;
    localStorage.setItem("clip", this.last);
  }

  render() {
    const width = this.width ?? MAX;
    const w = Math.min(MAX, width), h = w * 2 / 3;
    const picture = name => div().id(`teddy-${name}`).absolute().left((width - w) / 2).bottom(0).w(w).h(h)
      .child(image(`mods/glass-teddy/clips/${name}.gif`).id(`clip-${name}`).w(w).h(h));
    return div().id("teddy").relative().size_full().overflow_hidden()
      .on_size_change((size, cx) => { this.width = size.width / settings().zoom; cx.notify(); })
      // The folded sidebar has no room for him.
      .when(width >= 160 && (!this.clip || this.covered), el => el.child(picture("rest")))
      .when(width >= 160 && !!this.clip, el => el.child(picture(this.clip)));
  }
}
