# herdr-setup

My [Herdr](https://github.com/herdrdev/herdr-app) desktop app setup for Windows: the Callum Glass layout,
two purple themes, alert sounds, and mods for the sidebar, tabs, status row, local ports and Teddy the cat.

Made with Herdr 0.1.21. You need Node.js for the laptop pill and the Claude status line.

## Install

1. Install the Herdr desktop app, start it one time, then close it.
2. Run this in PowerShell:

```powershell
git clone https://github.com/callum55/herdr-setup
cd herdr-setup
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

3. In Herdr, press Ctrl+Shift+L and choose **Callum Glass**.

Files that the script replaces go to `%USERPROFILE%\.config\herdr-setup-backup` first.

| Option | What it adds |
|---|---|
| `-Settings` | Replaces your `settings.json` and `keys.json` |
| `-Claude` | Installs the Claude Code status line script, which gives the Claude pill its numbers |
| `-Menu` | Adds "Open in Herdr" to the Explorer right-click menu |

For `-Claude`, `%USERPROFILE%\.claude\settings.json` must also contain this. Use your own user folder:

```json
"statusLine": { "type": "command", "command": "node C:/Users/YOU/.claude/statusline.js" }
```

To update, close Herdr, run `git pull`, then run the install script again.

## Before you install

Herdr mods run with your user permissions, so read the code first. In this setup:

- **Local panel** (`glass-local`) lists the dev programs and Docker containers that listen on a port. Its Stop
  button ends that program.
- **Status row** (`glass-status`) reads processor and memory use, and the Claude limits from `~/.claude/usage-limits.json`.
- **Sidebar** (`glass-side`) runs `git` in your project folders and makes small copies of their icons.
- **Teddy** (`glass-teddy`) uses the internet only if you run `update.js` yourself. It then gets new GIFs from
  [callum55/public](https://github.com/callum55/public).

## Licence

Apache-2.0, with parts from Herdr. The font and the pictures have their own terms. See [NOTICE](NOTICE).
