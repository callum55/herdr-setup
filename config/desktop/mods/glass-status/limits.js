// Claude plan limits. ~/.claude/statusline.js writes them each time a Claude session draws its status line.
import { home, readTextFile } from "herdr";

export async function readLimits() {
  const saved = JSON.parse(await readTextFile(`${home()}/.claude/usage-limits.json`));
  const now = Date.now() / 1000;
  return [["5h", saved.five_hour], ["7d", saved.seven_day]].filter(([, w]) => w).map(([label, w]) => {
    const left = w.resets_at - now;
    return { label, percent: left > 0 ? Math.round(w.used_percentage) : 0, at: left > 0 ? clock(w.resets_at) : "",
      resets: left > 0 ? `resets in ${until(left)}` : "has reset" };
  });
}

// "9:10 PM" today, "Fri 1:00 PM" on another day.
function clock(epoch) {
  const at = new Date(epoch * 1000), h = at.getHours();
  const time = `${h % 12 || 12}:${String(at.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  return at.toDateString() === new Date().toDateString() ? time : `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][at.getDay()]} ${time}`;
}

function until(s) {
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
