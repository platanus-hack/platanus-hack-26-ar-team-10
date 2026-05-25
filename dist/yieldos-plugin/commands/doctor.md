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
hooks, audit setup, and optional pack lock work:

```bash
yieldos-doctor --next
```
