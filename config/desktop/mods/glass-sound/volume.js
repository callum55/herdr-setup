// The alert volume. Herdr has no volume setting, so each step is its own, quieter copy of the two tones:
// sounds/levels/<alert>-10.mp3 to -90.mp3, and sounds/callum-<alert>.mp3 for 100%. Made from that one with
// ffmpeg -af volume=<33.2 * log10(percent / 100)>dB, so 50% sounds about half as loud.
import { appHome, readTextFile, settings, writeTextFile } from "herdr";

export const STEP = 10;

export const file = (alert, percent) => percent >= 100 ? `sounds/callum-${alert}.mp3` : `sounds/levels/${alert}-${percent}.mp3`;

// 0 is off. A sound of the person's own counts as 100.
export function volume() {
  const { enabled, done } = settings().sounds ?? {};
  return enabled === false ? 0 : Number(/levels\/done-(\d+)\.mp3$/.exec(done ?? "")?.[1] ?? 100);
}

// Off keeps the files, so the last level is still there.
export async function save(percent) {
  const path = `${appHome()}/settings.json`;
  const text = await readTextFile(path), all = JSON.parse(text ?? "{}");
  all.sounds = percent ? { ...all.sounds, enabled: true, done: file("done", percent), blocked: file("blocked", percent) }
    : { ...all.sounds, enabled: false };
  const next = JSON.stringify(all, null, 2) + "\n";
  if (next !== text) await writeTextFile(path, next, text);
}
