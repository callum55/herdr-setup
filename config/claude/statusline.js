#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

let raw = '';
process.stdin.on('data', c => raw += c);
process.stdin.on('end', () => {
  const d = JSON.parse(raw);

  // ── Extract ────────────────────────────────────────────────────────────────
  const model      = d.model?.display_name ?? 'Claude';
  const dir        = d.workspace?.current_dir ?? d.cwd ?? '.';
  const folder     = path.basename(dir) || dir;
  const pct        = Math.floor(d.context_window?.used_percentage ?? 0);
  const tokIn      = d.context_window?.total_input_tokens  ?? 0;
  const tokOut     = d.context_window?.total_output_tokens ?? 0;
  const winSize    = d.context_window?.context_window_size ?? 200000;
  const durationMs = d.cost?.total_duration_ms ?? 0;

  // ── Colors ─────────────────────────────────────────────────────────────────
  const R      = '\x1b[0m';
  const BOLD   = '\x1b[1m';
  const DIM    = '\x1b[2m';
  const CYAN   = '\x1b[96m';    // model
  const MAG    = '\x1b[95m';    // folder
  const YEL    = '\x1b[93m';    // branch + time
  const BLUE   = '\x1b[94m';    // empty bar
  const GREEN  = '\x1b[92m';    // bar low
  const ORANGE = '\x1b[38;5;214m'; // bar mid
  const RED    = '\x1b[91m';    // bar high

  const SEP = `${DIM}·${R}`;

  // ── Plan usage (5h / 7d) ───────────────────────────────────────────────────
  // Pro/Max only, and absent until the session's first API response.
  const limColor = p => p >= 90 ? RED : p >= 70 ? ORANGE : GREEN;
  const untilFmt = epoch => {
    const s = Math.max(0, epoch - Math.floor(Date.now() / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h >= 24 ? `${Math.floor(h / 24)}d${h % 24}h` : h > 0 ? `${h}h${m}m` : `${m}m`;
  };
  const limPart = (label, w) => {
    if (w?.used_percentage == null) return '';
    const p = Math.round(w.used_percentage);
    const reset = w.resets_at ? ` ${DIM}↻${untilFmt(w.resets_at)}${R}` : '';
    return `  ${SEP}  ${DIM}${label}${R} ${limColor(p)}${BOLD}${p}%${R}${reset}`;
  };
  // Saved for the Claude pill in Herdr. An idle session still has old numbers, so keep the newest:
  // a later reset time wins, and within one window the use only goes up.
  const saveLimits = rl => {
    if (!rl) return;
    const file = path.join(os.homedir(), '.claude', 'usage-limits.json');
    let old = {};
    try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    const next = { ...old };
    for (const key of ['five_hour', 'seven_day']) {
      const a = old[key], b = rl[key];
      if (b?.used_percentage == null || !b.resets_at) continue;
      const later = a ? b.resets_at - a.resets_at : Infinity;
      if (later > 60 || (later >= -60 && b.used_percentage > a.used_percentage))
        next[key] = { used_percentage: b.used_percentage, resets_at: b.resets_at };
    }
    if (JSON.stringify(next) === JSON.stringify(old)) return;
    const temp = `${file}.${process.pid}`;
    fs.writeFileSync(temp, JSON.stringify(next));
    fs.renameSync(temp, file);
  };
  try { saveLimits(d.rate_limits); } catch {}

  const usagePart = rl => limPart('5h', rl?.five_hour) + limPart('7d', rl?.seven_day);

  // ── Git branch ─────────────────────────────────────────────────────────────
  let gitPart = '';
  try {
    execFileSync('git', ['-C', dir, 'rev-parse', '--git-dir'], { stdio: 'ignore' });
    let branch = execFileSync('git', ['-C', dir, 'branch', '--show-current'], { encoding: 'utf8', stdio: ['pipe','pipe','ignore'] }).trim();
    if (!branch) branch = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['pipe','pipe','ignore'] }).trim();
    gitPart = `  ${SEP}  ${YEL}${BOLD}\u23b7  ${branch}${R}`;
  } catch {}

  // ── Line 1 ─────────────────────────────────────────────────────────────────
  process.stdout.write(`${CYAN}${BOLD}\uD83E\uDD16 ${model}${R}  ${SEP}  ${MAG}${BOLD}\uD83D\uDCC1 ${folder}${R}${gitPart}\n`);

  // ── Token bar ──────────────────────────────────────────────────────────────
  const BAR_W  = 20;
  const filled = Math.min(Math.floor(pct * BAR_W / 100), BAR_W);
  const empty  = BAR_W - filled;
  const barColor = pct >= 90 ? RED : pct >= 70 ? ORANGE : GREEN;
  const bar = `${barColor}${BOLD}${'▪'.repeat(filled)}${R}${BLUE}${'·'.repeat(empty)}${R}`;

  // ── Token counts ───────────────────────────────────────────────────────────
  const total   = tokIn + tokOut;
  const tokFmt  = total >= 1000 ? `${(total / 1000).toFixed(1)}k` : `${total}`;
  const winFmt  = `${Math.round(winSize / 1000)}k`;

  // ── Session time ───────────────────────────────────────────────────────────
  const secs    = Math.floor(durationMs / 1000);
  const hrs     = Math.floor(secs / 3600);
  const mins    = Math.floor((secs % 3600) / 60);
  const secsRem = secs % 60;
  const timeFmt = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m ${secsRem}s`;

  // ── Line 2 ─────────────────────────────────────────────────────────────────
  process.stdout.write(`  ${bar}  \uD83E\uDE99 ${tokFmt}${DIM}/${winFmt}${R} (${pct}%)  ${SEP}  ${YEL}\u23F1  ${timeFmt}${R}${usagePart(d.rate_limits)}\n`);
});
