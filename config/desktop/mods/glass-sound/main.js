// The alert sound pop-up: a volume slider, and a button to hear each tone.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Slider, SliderIndicator, SliderState, SliderThumb, SliderTrack } from "gpui-base";
import { playSound, theme } from "herdr";
import { STEP, file, save, volume } from "./volume.js";

export default class GlassSound extends View {
  init(_props, cx) {
    this.percent = volume();
    this.slider = SliderState.new({ min: 0, max: 100, step: STEP, value: this.percent });
    this.slider.on("change", (value, cx) => { if (value !== this.percent) { this.percent = value; cx.notify(); } });
    // Saved and played once, when the knob is let go.
    this.slider.on("release", (value, cx) => {
      this.percent = value;
      this.play("done");
      this.store(cx);
      cx.notify();
    });
  }

  play(alert) { if (this.percent) playSound(file(alert, this.percent)); }

  // One write at a time; the last level wins.
  store(cx) {
    if (this.saving) return;
    this.saving = true;
    cx.spawn(async cx => {
      let saved;
      this.failed = false;
      try { while (saved !== this.percent) { const next = this.percent; await save(next); saved = next; } }
      catch (e) { this.failed = true; console.log(`sound: ${e}`); }
      this.saving = false;
      cx.notify();
    });
  }

  button(t, alert, color, label) {
    const on = this.percent > 0;
    return h_flex().id(`sound-${alert}`).flex_1().h(30).gap(7).items_center().justify_center().rounded(8).bg(t.raised)
      .text_color(on ? t.foreground : t.dim).tooltip(on ? "Hear this tone" : "The sound is off")
      .when(on, el => el.cursor_pointer().hover(s => s.bg(t.selected)).on_click(() => this.play(alert)))
      .child(div().size(7).rounded(4).bg(on ? color : t.dim)).child(label);
  }

  render() {
    const t = theme(), on = this.percent > 0;
    return v_flex().id("glass-sound").size_full().p(14).gap(12).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(h_flex().gap(8).items_center()
        .child(svg(`mods/glass-sound/${on ? "on" : "off"}.svg`).size(16).text_color(on ? t.solid : t.dim))
        .child(div().flex_1().font_bold().child("Alert sound"))
        .child(div().font_bold().text_color(this.failed ? t.blocked : on ? t.solid : t.dim)
          .child(this.failed ? "Not saved" : on ? `${this.percent}%` : "Off")))
      .child(Slider.new(this.slider).child(
        SliderTrack.new(this.slider).flex().items_center().h(24).w_full().px(8).cursor_pointer().child(
          SliderIndicator.new(this.slider).relative().w_full().h(6).rounded(3).bg(t.raised)
            .range_style(fill => fill.rounded(3).bg(t.accent))
            .child(SliderThumb.new(this.slider).size(16).rounded(8).bg(t.foreground).border(3).border_color(t.accent).ml(-8).top(-5)))))
      .child(h_flex().gap(8).child(this.button(t, "done", t.done, "Done")).child(this.button(t, "blocked", t.blocked, "Needs you")));
  }
}
