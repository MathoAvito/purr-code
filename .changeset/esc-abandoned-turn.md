---
"purr-code": patch
---

Pressing Esc mid-turn no longer leaves the purr running for ~10 minutes: a turn with no activity for `abandonedTurnSeconds` (default 90) fades out, and resumes on the next tool use (#36). To load the new hooks after upgrading, run `purrcode install` again and restart Claude Code.
