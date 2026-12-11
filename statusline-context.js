#!/usr/bin/env node
// Status line: model + how full the context window is.
// Green < 120k tokens, yellow 120k-149k, red >= 150k (time to /context-hygiene and hand off).
const fs = require("fs");

let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let d = {};
  try { d = JSON.parse(raw || "{}"); } catch {}
  const model = (d.model && (d.model.display_name || d.model.id)) || "Claude";
  const modelId = (d.model && d.model.id) || "";
  const cw = d.context_window || {};

  let size = Number(cw.context_window_size) || (/\[1m\]/i.test(modelId) ? 1000000 : 200000);
  let pct = Number(cw.used_percentage);
  let used = null;

  if (!Number.isFinite(pct)) {
    used = lastUsage(d.transcript_path);
    pct = used == null ? null : (used / size) * 100;
  } else {
    used = Math.round((pct / 100) * size);
  }

  if (pct == null) { process.stdout.write(`${model} · ctx --`); return; }

  // Same token limits as hooks/context-check.js (quality tracks tokens, not % of the window).
  const WARN = Number(process.env.CTX_WARN) || 120000;
  const HANDOFF = Number(process.env.CTX_HANDOFF) || 150000;
  const p = Math.round(pct);
  const color = used >= HANDOFF ? "\x1b[31m" : used >= WARN ? "\x1b[33m" : "\x1b[32m";
  const k = (n) => `${Math.round(n / 1000)}k`;
  const hint = used >= HANDOFF ? " → handoff" : "";
  process.stdout.write(`${model} · ${color}ctx ${p}% (${k(used)}/${k(size)})${hint}\x1b[0m`);
});

// Tokens sent on the latest main-thread turn, read from the session log.
function lastUsage(path) {
  if (!path) return null;
  try {
    const st = fs.statSync(path);
    const len = Math.min(st.size, 512 * 1024);
    const buf = Buffer.alloc(len);
    const fd = fs.openSync(path, "r");
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!l.includes('"usage"')) continue;
      let j; try { j = JSON.parse(l); } catch { continue; }
      if (j.isSidechain) continue;
      const u = j.message && j.message.usage;
      if (!u) continue;
      const t = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      if (t > 0) return t;
    }
  } catch {}
  return null;
}
