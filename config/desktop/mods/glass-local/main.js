// Local: the dev programs and Docker containers that listen on a port of this computer, with Open and Stop.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Scrollbar } from "gpui-base";
import { appHome, checking, exec, layout, props, theme, window } from "herdr";

const POLL = 5000;          // netstat only: light
const FULL = 60000;         // the full scan, when no port changed
const SURE = 4000;          // how long Stop waits for the second click
const NOT_WEB = /^(postgres|mysqld|mariadbd|mongod|redis-server)$/;
const DB_PORT = new Set([3306, 5432, 6379, 27017, 54322]);

const find = (node, id) => !node || node.id === id ? node : (node.children ?? []).map(c => find(c, id)).find(Boolean);

function shown() {
  if (window()?.visible === false) return false;
  const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
  return !panel || (!panel.hidden && body?.active === "local");
}

// Every listener as "pid port". Its remote address has port 0 in every Windows language.
const listeners = text => text.split("\n").map(line => /^\s*TCP\s+\S+:(\d+)\s+\S+:0\s+\S+\s+(\d+)\s*$/.exec(line))
  .filter(Boolean).map(m => `${m[2]} ${m[1]}`).sort().join();

const script = args => exec("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
  `${appHome()}/mods/glass-local/ports.ps1`, ...args]);

async function ask(args) {
  const r = await script(args);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0]);
  return JSON.parse(r.stdout);
}

function ago(seconds) {
  if (seconds < 60) return "just started";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ${Math.floor(seconds % 3600 / 60)} min`;
  return `${Math.floor(seconds / 86400)} d`;
}

const baseName = path => (path ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();

export default class Local extends View {
  init(_props, cx) {
    this.items = []; this.details = new Map(); this.stopping = new Set();
    this.sure = null; this.note = null; this.loaded = false; this.seen = null; this.fullAt = 0;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(500, cx => {
      const now = shown(), opened = now && !this.wasShown;
      this.wasShown = now;
      if (now && (opened || Date.now() - this.at >= POLL)) this.refresh(cx);
    });
  }

  refresh(cx, force = false) {
    if (force) this.seen = null;
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const now = listeners((await exec("netstat", ["-ano"])).stdout);
        if (now !== this.seen || Date.now() - this.fullAt >= FULL) {
          this.scanning = true;
          cx.notify();
          this.take(await ask(this.details.size ? ["-Known", [...this.details.keys()].join()] : []));
          this.seen = now;
          this.fullAt = Date.now();
        }
        this.error = null;
      } catch (e) { this.error = `The scan failed: ${e.message ?? e}`; }
      this.busy = this.scanning = false;
      this.at = Date.now();
      cx.notify();
    });
  }

  take({ programs, containers }) {
    const old = this.details, now = Date.now();
    this.details = new Map();
    this.items = programs.map(p => {
      const key = `${p.pid}:${p.started}`;
      const { folder } = p.folder !== undefined ? p : old.get(key) ?? {};
      this.details.set(key, { folder });
      return { ...p, key, folder, since: now - p.age * 1000, title: baseName(folder) || p.name, web: !NOT_WEB.test(p.name) };
    }).concat(containers.map(c => ({ ...c, key: c.container, title: c.name, name: "docker", folder: c.image, web: true })))
      .sort((a, b) => a.ports[0] - b.ports[0]);
    this.loaded = true;
  }

  // The first click asks, the second one stops it.
  stop(item, cx) {
    if (this.stopping.has(item.key)) return;
    if (this.sure !== item.key) {
      this.sure = item.key; this.note = null;
      const asked = this.asked = {};
      cx.timer.after(SURE, cx => { if (this.asked === asked) { this.sure = null; cx.notify(); } });
      cx.notify();
      return;
    }
    this.sure = this.asked = null;
    this.stopping.add(item.key);
    cx.spawn(async cx => {
      try {
        const r = await ask(item.container ? ["-StopContainer", item.container] : ["-Stop", String(item.pid), "-Started", item.started]);
        if (r.ok) {
          this.items = this.items.filter(i => i.key !== item.key);
          this.note = { good: true, text: `Stopped ${item.title} on port ${item.ports.join(", ")}` };
        } else this.note = { text: `Did not stop ${item.title}: ${r.error}` };
      } catch (e) { this.note = { text: `Did not stop ${item.title}: ${e.message ?? e}` }; }
      this.stopping.delete(item.key);
      this.refresh(cx, true);
      cx.notify();
    });
    cx.notify();
  }

  open(port, cx) {
    cx.spawn(async cx => {
      try { await exec("rundll32", ["url.dll,FileProtocolHandler", `http://localhost:${port}`]); }
      catch (e) { this.note = { text: `Did not open port ${port}: ${e.message ?? e}` }; cx.notify(); }
    });
  }

  row(item, t) {
    const sure = this.sure === item.key, stopping = this.stopping.has(item.key);
    const button = (id, label, tip) => h_flex().id(`${id}-${item.key}`).h(26).px(10).flex_none().items_center().rounded(8)
      .text_size(12).font_medium().cursor_pointer().accessibility_label(tip).tooltip(tip).child(label);
    const facts = [item.name, item.since && ago((Date.now() - item.since) / 1000), item.memory && `${item.memory} MB`, item.lan && "open to your network"];
    return v_flex().id(`local-${item.key}`).flex_none().px(12).py(10).gap(7).rounded(11).bg(t.raised).opacity(stopping ? 0.55 : 1)
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(14).font_bold().child(item.title))
        .child(button("stop", stopping ? "Stopping…" : sure ? "Click to stop" : "Stop", `Stop ${item.title}`)
          .bg(sure ? t.blocked : t.hover).text_color(sure ? "#1f1a1d" : t.foreground)
          .hover(s => s.bg(t.blocked).text_color("#1f1a1d")).on_click((_e, cx) => this.stop(item, cx))))
      .child(h_flex().gap(6).flex_wrap().children(item.ports.map(port => {
        const web = item.web && !DB_PORT.has(port);
        return h_flex().id(`port-${item.key}-${port}`).h(24).px(9).items_center().rounded(7).text_size(12.5).font_bold()
          .bg(web ? t.solid : t.hover).text_color(web ? t.solid_foreground : t.foreground)
          .when(web, el => el.cursor_pointer().hover(s => s.opacity(0.85)).tooltip(`Open http://localhost:${port}`)
            .accessibility_label(`Open port ${port} in the browser`).on_click((_e, cx) => this.open(port, cx)))
          .child(String(port));
      })))
      .child(div().text_size(11.5).text_color(t.muted).truncate().child(facts.filter(Boolean).join("  ·  ")))
      .when(Boolean(item.folder), el => el.child(div().id(`folder-${item.key}`).text_size(11.5).text_color(t.dim).truncate()
        .tooltip(item.folder).child(item.folder)));
  }

  render(_cx) {
    const t = theme(), bare = props()?.bare === true;
    return v_flex().id("local").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child(h_flex().h(bare ? 32 : 42).flex_none().px(14).gap(8).items_center().text_size(12.5)
        .child(div().font_medium().child("Local"))
        .child(h_flex().h(19).px(7).gap(5).items_center().rounded(6).bg((this.items.length ? t.working : t.muted) + "26").text_size(11).font_bold()
          .text_color(this.items.length ? t.working : t.muted).child(div().size(6).rounded(3).bg(this.items.length ? t.working : t.muted)).child(`${this.items.length} running`))
        .child(div().flex_1())
        .child(div().id("local-refresh").px(7).py(3).rounded(6).text_size(11.5).text_color(t.muted).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.refresh(cx, true)).child(this.scanning ? "Checking…" : "Refresh")))
      .when(Boolean(this.note || this.error), el => el.child(div().px(14).pb(8).flex_none().text_size(11.5)
        .text_color(!this.error && this.note.good ? t.working : t.blocked).child(this.error ?? this.note.text)))
      .child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("local-list").absolute().inset_0().overflow_y_scroll().px(10).pb(10).gap(8)
          .children(this.items.map(item => this.row(item, t)))
          .when(!this.items.length, el => el.child(div().p(6).text_color(t.dim)
            .child(this.loaded ? "No dev servers are running on this computer." : "Looking for dev servers…"))))
        .child(Scrollbar.vertical("local-list").absolute().inset_0()));
  }
}
