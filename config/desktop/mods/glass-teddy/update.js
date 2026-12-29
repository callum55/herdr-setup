// Gets Teddy's newest GIFs: node update.js
// They come from https://github.com/callum55/public (teddy-large-clips, the 384px ones). The pictures stay
// as they are. Only the timing changes: the first frame, where he sits, stays longer so there is time to load
// the clip, and it comes again at the end for ten minutes, so a clip never starts again before main.js takes
// it away. It also writes rest.gif, the sitting Teddy, and clips.js, the list with each clip's length.
const fs = require("fs"), path = require("path");
const REPO = "callum55/public", SIT = 2300, HOLD = 600000;
const out = path.join(__dirname, "clips");

async function get(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} ${url}`);
  return answer;
}

// A GIF as its header and its blocks.
function read(gif) {
  const table = flags => flags & 128 ? 3 * (2 << (flags & 7)) : 0;
  const skip = at => { while (gif[at]) at += gif[at] + 1; return at + 1; };
  let at = 13 + table(gif[10]);
  const head = gif.subarray(0, at), blocks = [];
  while (gif[at] !== 0x3b) {
    const start = at;
    let kind = "image";
    if (gif[at] === 0x21) {
      kind = gif[at + 1] === 0xf9 ? "time" : "other"; // "other" is the loop setting
      at = skip(at + 2);
    } else if (gif[at] === 0x2c) at = skip(at + 11 + table(gif[at + 9]));
    else throw new Error("not a GIF block");
    blocks.push({ kind, data: Buffer.from(gif.subarray(start, at)) });
  }
  return { head, blocks };
}

const write = (head, blocks) => Buffer.concat([head, ...blocks.map(b => b.data), Buffer.from([0x3b])]);

function once(gif) {
  const { head, blocks } = read(gif);
  const frames = blocks.filter(b => b.kind !== "other"); // no loop setting: once
  const times = frames.filter(b => b.kind === "time"), image = frames.find(b => b.kind === "image");
  if (frames[0] !== times[0] || times.length * 2 !== frames.length) throw new Error("a frame has no time");
  const time = b => b.data.readUInt16LE(4) * 10;
  const end = { kind: "time", data: Buffer.from(times[0].data) };
  end.data.writeUInt16LE(HOLD / 10, 4);
  times[0].data.writeUInt16LE(Math.max(SIT, time(times[0])) / 10, 4);
  return {
    clip: write(head, [...frames, end, image]),
    rest: write(head, [times[0], image]),
    length: times.reduce((sum, b) => sum + time(b), 0),
  };
}

(async () => {
  const { sha } = await (await get(`https://api.github.com/repos/${REPO}/commits/HEAD`)).json();
  const { tree } = await (await get(`https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`)).json();
  const found = tree.map(f => f.path.match(/^teddy-large-clips\/([\w-]+)\/teddy-\1-384px\.gif$/)).filter(Boolean);
  if (!found.length) throw new Error("no clips found");
  const clips = {};
  while (found.length) await Promise.all(found.splice(0, 6).map(async ([file, name]) => {
    const answer = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/${file}`);
    clips[name] = once(Buffer.from(await answer.arrayBuffer()));
  }));
  // Only now, with every clip here, the old ones go.
  const names = Object.keys(clips).sort();
  fs.mkdirSync(out, { recursive: true });
  for (const name of names) fs.writeFileSync(path.join(out, `${name}.gif`), clips[name].clip);
  fs.writeFileSync(path.join(out, "rest.gif"), clips[names[0]].rest);
  fs.writeFileSync(path.join(__dirname, "clips.js"), `// Made by update.js from ${REPO} ${sha.slice(0, 7)}: each clip's length in ms.\n`
    + `export const CLIPS = {\n${names.map(n => `  "${n}": ${clips[n].length},\n`).join("")}};\n`);
  for (const file of fs.readdirSync(out)) if (file !== "rest.gif" && !clips[file.replace(/\.gif$/, "")]) fs.unlinkSync(path.join(out, file));
  console.log(`${names.length} clips from ${sha.slice(0, 7)}`);
})().catch(error => { console.error(error.message); process.exit(1); });
