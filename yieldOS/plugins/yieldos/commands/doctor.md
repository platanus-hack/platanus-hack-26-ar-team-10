---
allowed-tools: Bash(yieldos-doctor:*)
description: Diagnose yieldOS runtime, hooks, policy, and pack status
---

# Doctor

Run the project diagnostics:

```bash
yieldos-doctor $ARGUMENTS
```

Use `--next` to include exact first-run actions for missing config, native Git
hooks, audit setup, optional pack lock work, and required enterprise pack-lock
repair when an org overlay requires `agent-pack-lock`:

```bash
yieldos-doctor --next
```
