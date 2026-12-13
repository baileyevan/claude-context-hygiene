---
name: context-hygiene
description: Check how heavy this session's context is and decide whether to keep going or hand off to a fresh session via HANDOFF.md. Use when the user types /context-hygiene, says the session feels slow, long or confused, or asks to hand off, wrap up or continue later.
---

# Context hygiene

Long context makes answers worse and every turn more expensive. This skill checks the session and, if needed, hands it off cleanly.

## 1. Check the session

Answer each briefly from what you can see in this conversation:

- **Length:** roughly how many turns, and how many large files, logs or outputs were read?
- **Topic drift:** is the current task the same one the session started with?
- **Staleness:** have files you read earlier since changed? Have you corrected yourself or contradicted earlier statements?
- **Warning signs:** repeated mistakes, forgetting earlier instructions, redoing finished work, vague or invented details.

## 2. Decide

- **Keep going:** short session, one topic, no warning signs. Say so in one line and continue.
- **Hand off:** long session, topic changed, or any warning sign. Say why in one line and go to step 3.

When unsure, hand off. A fresh session with a good handoff costs far less than continuing in a cluttered one.

## 3. Hand off

Write `HANDOFF.md` in the project root (overwrite the old one if there is one). Facts only, no transcript, aim for under 60 lines:

```markdown
# Handoff — <date>

## Goal
<one or two sentences: what the user is trying to achieve>

## Done
- <finished items, with file paths, commits or PRs>

## Decisions
- <decision> — <why> (only ones a new session would otherwise re-debate)

## Next steps
1. <the very next action>
2. ...

## Files touched
- <path> — <what changed>

## Open questions / unverified
- <anything not checked, or waiting on the user>
```

Rules:
- Verify every "Done" item (file exists, test passed, commit present) before listing it. Put anything unverified under "Open questions / unverified".
- No long code blocks; point to file paths instead.
- Don't copy secrets, tokens or personal data into it.

Then start the continuation session:

- **Desktop app** (the `start_session` tool is available): start it yourself with `initiation` "user_asked", `context` "fresh", `use_worktree` false, title `Continue: <task>`, prompt `Read HANDOFF.md in <project folder> and continue from Next steps item 1.`, and the Goal and Decisions as `background`. If the start is refused, propose it with `initiation` "own_initiative" so the user can start it with one click. Then stop working in this session and say in one line where the work went (link the session).
- **Terminal** (no such tool): tell the user, in two lines, that HANDOFF.md is written (link it) and to start a new session in this folder and say: `Read HANDOFF.md and continue.`

## Starting from a handoff

When a new session is told to read HANDOFF.md: read it, re-check anything under "Open questions / unverified" and any file you will edit, then do "Next steps" item 1. Don't re-read the whole codebase.
