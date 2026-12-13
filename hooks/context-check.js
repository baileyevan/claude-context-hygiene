#!/usr/bin/env node
// UserPromptSubmit hook: when the session's context gets big, tell Claude to
// warn the user and then hand off automatically (write HANDOFF.md and start a
// continuation session). Works wherever hooks run (terminal and desktop app).
//
// Levels (tokens in the latest main-thread request):
//   >= WARN  -> one-time heads-up: "getting long, consider a handoff soon"
//   >= HANDOFF -> hand off now (with CTX_AUTO_HANDOFF=0, only recommend it);
//                repeats every REPEAT tokens after that
// Override with env vars CTX_WARN, CTX_HANDOFF, CTX_REPEAT, CTX_AUTO_HANDOFF.
const fs = require("fs");
const os = require("os");
const path = require("path");

const WARN = Number(process.env.CTX_WARN) || 120000;
const HANDOFF = Number(process.env.CTX_HANDOFF) || 150000;
const REPEAT = Number(process.env.CTX_REPEAT) || 25000;
const AUTO = process.env.CTX_AUTO_HANDOFF !== "0";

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
    level === "handoff" && AUTO
      ? `CONTEXT CHECK: this session is at about ${k} tokens, past the handoff point (${HANDOFF / 1000}k). ` +
        `AUTO-HANDOFF, a standing instruction from the user; do it without asking: ` +
        `(1) Answer the user's message or finish the step you are on, but start no new work. ` +
        `(2) Write HANDOFF.md in the project root as in the /context-hygiene skill, step 3. ` +
        `(3) If the start_session tool (mcp__ccd_session__start_session) is available, start the continuation ` +
        `session with it: initiation "user_asked", context "fresh", use_worktree false, title "Continue: <task>", ` +
        `prompt "Read HANDOFF.md in <project folder> and continue from Next steps item 1.", background = the Goal ` +
        `and Decisions from HANDOFF.md. If that start is refused, propose it with initiation "own_initiative" and ` +
        `tell the user one click starts it. Without that tool (terminal), tell the user to open a new session ` +
        `and say: Read HANDOFF.md and continue. ` +
        `(4) Then stop working here: say in one line that the work moved to the new session, with its link. ` +
        `If you already handed off in this session, only remind the user in one line.`
      : level === "handoff"
      ? `CONTEXT CHECK: this session is at about ${k} tokens, past the handoff point (${HANDOFF / 1000}k). ` +
        `Answer the user's message, then end your reply with one line recommending a handoff, ` +
        `and offer to run /context-hygiene to write HANDOFF.md so they can continue in a new session. ` +
        `If you are mid-task, finish the current step first. Don't repeat this if the user already declined.`
      : `CONTEXT CHECK: this session is at about ${k} tokens (heads-up level ${WARN / 1000}k). ` +
        (AUTO
          ? `After answering, add one short line telling the user the session is getting long and will hand off ` +
            `automatically at about ${HANDOFF / 1000}k. Keep steps small so it can stop at a clean point.`
          : `After answering, add one short line telling the user the session is getting long and a handoff ` +
            `(/context-hygiene) will be worth doing at a good stopping point.`);

  process.stdout.write(
    JSON.stringify({
      systemMessage: `Context ~${k} tokens${level === "handoff" ? (AUTO ? " — handing off to a new session" : " — time to hand off (/context-hygiene)") : " — getting long"}`,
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
