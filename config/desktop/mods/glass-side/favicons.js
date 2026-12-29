// Each local space's favicon, found by favicon.ps1 in its project folder and kept in favicons/.
import { appHome, checking, exec } from "herdr";

const AGAIN = 10 * 60000; // look again for a new or changed icon

export class Favicons {
  constructor() { this.byRoot = new Map(); } // folder -> { path, at, busy }

  // The icon for a folder, or null while unknown or when it has none.
  get(root, cx) {
    if (!root) return null;
    const known = this.byRoot.get(root);
    if (!checking() && cx && !known?.busy && Date.now() - (known?.at ?? 0) > AGAIN) this.look(root, known, cx);
    return known?.path ?? null;
  }

  look(root, known, cx) {
    const entry = { path: known?.path ?? null, at: Date.now(), busy: true };
    this.byRoot.set(root, entry);
    cx.spawn(async cx => {
      try {
        const r = await exec("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
          `${appHome()}/mods/glass-side/favicon.ps1`, "-Root", root, "-AppHome", appHome()]);
        if (r.code === 0) entry.path = r.stdout.trim() || null;
        else console.log(`favicon: ${root}: ${r.stderr}`);
      } catch (e) { console.log(`favicon: ${root}: ${e}`); }
      entry.busy = false;
      cx.notify();
    });
  }
}
