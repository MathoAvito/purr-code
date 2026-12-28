---
"purr-code": patch
---

`purrcode volume`, `on` and `off` now stick between turns: the CLI reads and writes the same config as the installed plugin instead of a separate one (#42). `purrcode doctor` no longer reports the bundled sound as missing on a healthy install. If you changed the volume or muted the purr before upgrading, set it once more.
