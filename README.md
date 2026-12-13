# claude-context-hygiene

Keep Claude Code sharp in long sessions. Answers get worse and each turn costs more as the context grows, so this setup tells you when it's time to start fresh, and hands the work over cleanly.

Three parts, each usable on its own:

| Part | What it does |
|---|---|
| `skills/context-hygiene/SKILL.md` | `/context-hygiene` skill: checks how heavy the session is, and if needed writes a `HANDOFF.md` (goal, done, decisions, next steps, files touched, open questions) so a new session can pick up. |
| `hooks/context-check.js` | `UserPromptSubmit` hook: at 120k tokens Claude warns once; at 150k it tells Claude to hand off automatically: finish the current step, write `HANDOFF.md`, and (in the desktop app) start a fresh session that continues from it, repeating every 25k. Set `CTX_AUTO_HANDOFF=0` to only recommend a handoff instead. Never blocks a prompt. |
| `statusline-context.js` | Status line: model and context used, e.g. `Opus 5.5 · ctx 9% (34k/400k)`. Green under 120k tokens, yellow from 120k, red from 150k with "→ handoff". |

Thresholds are absolute tokens, not a % of the window: quality tracks how much is in context, and with a large window auto-compact comes far too late. They're a heuristic; tune them with the env vars below.

## Install

Needs [Node.js](https://nodejs.org) on your PATH. Claude's config folder is `~/.claude` (Windows: `C:\Users\<you>\.claude`).

1. **Skill:** copy `skills/context-hygiene/` to `~/.claude/skills/context-hygiene/`.
2. **Hook:** copy `hooks/context-check.js` to `~/.claude/hooks/`.
3. **Status line:** copy `statusline-context.js` to `~/.claude/`.
4. Add to `~/.claude/settings.json` (merge with what's there; use the full path to your `.claude` folder, with forward slashes on Windows):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"/full/path/to/.claude/hooks/context-check.js\"",
            "timeout": 10
          }
        ]
      }
    ]
  },
  "statusLine": {
    "type": "command",
    "command": "node \"/full/path/to/.claude/statusline-context.js\""
  }
}
```

Start a new Claude Code session. Type `/context-hygiene` any time to check the session.

## Settings

Set these environment variables to change the limits (both the hook and the status line read them):

| Variable | Default | Meaning |
|---|---|---|
| `CTX_WARN` | 120000 | One-time warning |
| `CTX_HANDOFF` | 150000 | Hand off (or only recommend it, with `CTX_AUTO_HANDOFF=0`) |
| `CTX_REPEAT` | 25000 | Repeat the recommendation every N tokens past `CTX_HANDOFF` (hook only) |
| `CTX_AUTO_HANDOFF` | 1 | `0` = only recommend a handoff instead of doing it (hook only) |

## How it reads the token count

Both scripts read the latest main-thread request's token usage from the session transcript Claude Code passes them. The hook keeps a small per-session state file in the OS temp folder so the one-time warning isn't repeated.

## Uninstall

Delete the copied files and remove the `hooks.UserPromptSubmit` entry and `statusLine` from `settings.json`.
