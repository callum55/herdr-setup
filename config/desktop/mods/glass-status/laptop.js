// How busy this laptop is. Node answers in well under a second; PowerShell needs about two.
import { exec } from "herdr";

export const NAME = "Laptop", EVERY = 5000;
const READ = `const o=require("os");let i=0,a=0;for(const{times:t}of o.cpus()){i+=t.idle;a+=t.idle+t.user+t.sys+t.irq}
console.log(JSON.stringify({total:o.totalmem(),free:o.freemem(),idle:i,all:a}))`;

// Processor use is the busy share of the time since the last reading, so the first one has none.
export async function readLaptop(last) {
  const now = JSON.parse((await exec("node", ["-e", READ], { timeout: 10000 })).stdout);
  const span = last ? now.all - last.all : 0;
  return { ...now, cpu: span > 0 ? Math.round(100 * (1 - (now.idle - last.idle) / span)) : null,
    ram: Math.round(100 * (1 - now.free / now.total)) };
}
