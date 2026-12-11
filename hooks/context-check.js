#!/usr/bin/env node
// UserPromptSubmit hook: when the session's context gets big, tell Claude to
// warn the user and offer a handoff. Works wherever hooks run (terminal and desktop app).
//
// Levels (tokens in the latest main-thread request):
//   >= WARN  -> one-time heads-up: "getting long, consider a handoff soon"
//   >= HANDOFF -> recommend a handoff now; repeats every REPEAT tokens after that
// Override with env vars CTX_WARN, CTX_HANDOFF, CTX_REPEAT.
const fs = require("fs");
const os = require("os");
const path = require("path");

const WARN = Number(process.env.CTX_WARN) || 120000;
const HANDOFF = Number(process.env.CTX_HANDOFF) || 150000;
const REPEAT = Number(process.env.CTX_REPEAT) || 25000;

let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  try {
    run(JSON.parse(raw || "{}"));
  } catch {
    // Never block the prompt because of this hook.
  }
  process.exit(0);
});

function run(input) {
  const used = lastUsage(input.transcript_path);
  if (used == null || used < WARN) return;

  const id = String(input.session_id || "unknown").replace(/[^\w-]/g, "");
  const stateFile = path.join(os.tmpdir(), `claude-ctx-${id}.json`);
  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch {}

  const k = `${Math.round(used / 1000)}k`;
  let level = null;
  if (used >= HANDOFF) {
    if (!state.handoffAt || used >= state.handoffAt + REPEAT) level = "handoff";
  } else if (!state.warned) {
    level = "warn";
  }
  if (!level) return;

  if (level === "handoff") state.handoffAt = used;
  state.warned = true;
  try { fs.writeFileSync(stateFile, JSON.stringify(state)); } catch {}

  const context =
    level === "handoff"
      ? `CONTEXT CHECK: this session is at about ${k} tokens, past the handoff point (${HANDOFF / 1000}k). ` +
        `Answer the user's message, then end your reply with one line recommending a handoff, ` +
        `and offer to run /context-hygiene to write HANDOFF.md so they can continue in a new session. ` +
        `If you are mid-task, finish the current step first. Don't repeat this if the user already declined.`
      : `CONTEXT CHECK: this session is at about ${k} tokens (heads-up level ${WARN / 1000}k). ` +
        `After answering, add one short line telling the user the session is getting long and a handoff ` +
        `(/context-hygiene) will be worth doing at a good stopping point.`;

  process.stdout.write(
    JSON.stringify({
      systemMessage: `Context ~${k} tokens${level === "handoff" ? " — time to hand off (/context-hygiene)" : " — getting long"}`,
      hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context },
    })
  );
}

// Tokens sent on the latest main-thread request, read from the session log.
function lastUsage(p) {
  if (!p) return null;
  try {
    const st = fs.statSync(p);
    const len = Math.min(st.size, 1024 * 1024);
    const buf = Buffer.alloc(len);
    const fd = fs.openSync(p, "r");
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!l.includes('"usage"')) continue;
      let j;
      try { j = JSON.parse(l); } catch { continue; }
      if (j.isSidechain) continue;
      const u = j.message && j.message.usage;
      if (!u) continue;
      const t = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      if (t > 0) return t;
    }
  } catch {}
  return null;
}
