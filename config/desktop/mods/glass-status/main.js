// Changed by callum55 from the "workspace-status" mod in Herdr 0.1.21 (Apache-2.0, see NOTICE).
// The row under the terminals: this machine, agent counts, Claude limits, how busy the laptop is, alert sound, settings, new tab and the palette key.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, keys, settings, openOverlay, checking, window } from "herdr";
import { readLimits } from "./limits.js";
import { NAME, EVERY, readLaptop } from "./laptop.js";

const BAR = 34;

// What the row needs with everything in it but the extras, one count pill included, and what goes first when
// that does not fit: [part, width it frees]. Measured at zoom 1.
const FULL = 1225, COUNT = 95, EXTRAS = 165;
const DROP = [["keys", 120], ["machine", 91], ["names", 94], ["times", 140], ["bars", 160], ["limits", 165], ["laptop", 250]];

function fit(width, counts) {
  let need = FULL + COUNT * (counts - 1);
  const show = { extras: need + EXTRAS <= width };
  for (const [part, frees] of DROP) {
    show[part] = need <= width;
    if (!show[part]) need -= frees;
  }
  return show;
}

// Same as volume() in mods/glass-sound/volume.js, which another mod cannot import.
function volume() {
  const { enabled, done } = settings().sounds ?? {};
  return enabled === false ? 0 : Number(/levels\/done-(\d+)\.mp3$/.exec(done ?? "")?.[1] ?? 100);
}

export default class GlassStatus extends View {
  init(_props, cx) {
    this.width = Infinity; // the row leaves parts out when the window is narrow
    if (checking()) return;
    this.measure(cx);
    cx.timer.every(EVERY, cx => this.measure(cx));
  }

  measure(cx) {
    if (this.busy || window()?.visible === false) return;
    this.busy = true;
    cx.spawn(async cx => {
      const last = this.laptop, limits = JSON.stringify(this.limits);
      this.limits = await readLimits().catch(() => null); // no file until a Claude session has run
      try { this.laptop = await readLaptop(last); }
      catch (e) { this.laptop = null; if (last) console.log(`laptop: ${e}`); }
      this.busy = false;
      if (this.laptop?.cpu !== last?.cpu || this.laptop?.ram !== last?.ram || JSON.stringify(this.limits) !== limits) cx.notify();
    });
  }

  // Teal is calm, yellow from 60% is busy, pink from 85% is when the laptop starts to slow down.
  part(t, label, percent, text) {
    const color = percent >= 85 ? t.blocked : percent >= 60 ? t.done : t.working;
    return h_flex().gap(6).items_center().child(label)
      .when(this.show.bars, el => el.child(div().w(BAR).h(6).rounded(3).bg(t.hover).overflow_hidden()
        .child(div().h(6).w(Math.max(3, BAR * Math.min(percent, 100) / 100)).rounded(3).bg(color))))
      .child(div().font_bold().text_color(color).child(text));
  }

  pill(t, id, icon, name, tip) {
    return h_flex().id(id).h(21).px(10).gap(12).flex_none().items_center().rounded(8).bg(t.raised).tooltip(this.show.names ? tip : `${name}: ${tip}`)
      .child(h_flex().gap(6).items_center().font_bold().text_color(t.solid).child(svg(icon).size(14)).when(this.show.names, el => el.child(name)));
  }

  laptopUse(t) {
    const { cpu, ram, total, free } = this.laptop, gb = n => (n / 2 ** 30).toFixed(1);
    return this.pill(t, "glass-laptop", "mods/glass-status/laptop.svg", NAME, `RAM ${ram}% used, ${gb(free)} GB free`)
      .when(cpu !== null, el => el.child(this.part(t, "CPU", cpu, `${cpu}%`)))
      .child(this.part(t, "RAM", ram, `${gb(total - free)} / ${gb(total)} GB`));
  }

  limitUse(t) {
    return this.pill(t, "glass-limits", "icons/claude.svg", "Claude", this.limits.map(w => `${w.label} limit ${w.resets}`).join(", "))
      .children(this.limits.map(w => this.part(t, w.label, w.percent, `${w.percent}%`)
        .when(Boolean(w.at) && this.show.times, el => el.child(div().text_color(t.muted).child(`↻ ${w.at}`)))));
  }

  hint() {
    const bound = keys().find(k => k.section === "global" && k.action === "app.palette")?.keys;
    return bound ? bound.split("-").map(p => p[0].toUpperCase() + p.slice(1)) : [];
  }

  button(t, id, icon, label, action) {
    return h_flex().id(id).size(22).flex_none().items_center().justify_center().rounded(6).text_color(t.muted)
      .hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label).on_click(action)
      .child(svg(icon.includes("/") ? icon : `mods/workspace-chrome/${icon}.svg`).size(14));
  }

  count(t, color, text) {
    return h_flex().h(21).px(9).gap(6).items_center().rounded(8).bg(color + "22").font_medium().text_color(color)
      .child(div().size(6).rounded(3).bg(color)).child(text);
  }

  render() {
    const t = theme();
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const list = agents();
    const needs = list.filter(a => a.status === "blocked").length;
    const done = list.filter(a => a.status === "done").length;
    const working = list.filter(a => a.status === "working").length;
    const sound = volume();
    this.show = fit(this.width, (needs > 0) + (done > 0) + (working > 0));
    return h_flex().id("glass-status").size_full()
      .on_size_change(({ width }, cx) => {
        const next = width / settings().zoom;
        if (next !== this.width) { this.width = next; cx.notify(); }
      }).px(12).gap(8).items_center().border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      .child(h_flex().id("glass-machines").h(21).px(10).gap(7).items_center().rounded(8).bg(t.raised).font_bold().text_color(t.solid).cursor_pointer().hover(s => s.bg(t.hover))
        .on_click(() => openOverlay({ mod: "glass-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } }))
        .child(svg(`mods/workspace-chrome/${machine ? "server" : "monitor"}.svg`).size(13)).when(this.show.machine, el => el.child(machine ?? "This computer")))
      .when(needs > 0, el => el.child(this.count(t, t.blocked, `${needs} ${needs === 1 ? "needs" : "need"} you`)))
      .when(done > 0, el => el.child(this.count(t, t.done, `${done} done`)))
      .when(working > 0, el => el.child(this.count(t, t.working, `${working} working`)))
      // The sidebar shows this total too, so it goes first when space is short.
      .when(this.show.extras, el => el.child(this.count(t, t.solid, `${list.length} ${list.length === 1 ? "agent" : "agents"}`)))
      .child(div().flex_1())
      .when(Boolean(this.limits?.length) && this.show.limits, el => el.child(this.limitUse(t)))
      .when(Boolean(this.laptop) && this.show.laptop, el => el.child(this.laptopUse(t)))
      .child(h_flex().gap(4).items_center()
        .child(this.button(t, "glass-sound-button", `mods/glass-sound/${sound ? "on" : "off"}.svg`, sound ? `Alert sound ${sound}%` : "Alert sound off",
          () => openOverlay({ mod: "glass-sound", kind: "popup", width: 264, height: 148 })))
        .child(this.button(t, "glass-settings", "settings", "Settings", () => run("app.settings")))
        .child(this.button(t, "glass-new", "plus", "New tab", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))))
      .when(this.show.keys, el => el.child(h_flex().id("glass-palette").gap(4).items_center().cursor_pointer().hover(s => s.text_color(t.foreground)).on_click(() => run("app.palette"))
        .children(this.hint().map(key => h_flex().h(19).px(7).items_center().rounded(6).border_1().border_color(t.border).bg(t.raised)
          .text_size(11).font_bold().text_color(t.solid).child(key)))
        .when(this.show.extras, el => el.child(div().ml(4).child("commands")))));
  }
}
