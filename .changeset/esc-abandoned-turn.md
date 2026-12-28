---
"purr-code": patch
---

Pressing Esc while Claude is thinking or writing no longer leaves the purr running for ~10 minutes: a turn with no activity for `abandonedTurnSeconds` (default 90) fades out, and resumes on the next tool use (#36). Long-running commands keep purring. Pressing Esc while a command is running can still purr until your next prompt, or up to 10 minutes. To load the new hooks after upgrading, run `purrcode install` again and restart Claude Code.
