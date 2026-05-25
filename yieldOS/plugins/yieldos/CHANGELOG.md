# Changelog

## yieldOS v0.17.0 - 2026-05-25

- Add product-trust hardening for manifest-pinned policy refresh, first-run doctor guidance, audit setup checks, and the self-contained oracle demo.
- Enforce enterprise org overlays with pack-lock verification before write-capable actions, including doctor repair guidance and bypass regression coverage.
- Keep standard-mode repos unchanged while making enterprise overlay enforcement explicit and verifiable.

## yieldOS v0.15.0 - 2026-05-11

- Add repo runtime config with `monitor`, `standard`, `strict`, and `enterprise` modes.
- Make `standard` the default so low-risk unlisted skills and MCPs review instead of blocking.
- Centralize quiet/pass/review/block CLI output and keep native Git hooks human-readable.
- Add `yieldos-config`, `yieldos-doctor`, and restrict-only org overlay support for B2B packs.

## yieldOS v0.14.0 - 2026-05-10

- Add native Git hook enforcement for Codex, shells, and other non-Claude hosts.
- Relax credential sentinel blocking so unrelated Bash works while explicit credential-path commands still block.
- Harden pre-push handling for Git hook remote arguments and first pushes from branches without upstreams.
- Add the landing benchmarks dashboard, Spanish README, and updated public install guidance.
- Expand deterministic code-audit coverage for real-world security checks.

## yieldOS v0.13.0 - 2026-05-10

- Publish accumulated team-agent-pack, code-audit, oracle, and enterprise productization work since the last public GitHub Release.
- Add enterprise controls for install trust, policy integrity, credential authorization, tamper-evident audit events, provider egress, evidence classification, governance, and runtime module boundaries.
- Harden code-audit and oracle coverage for docs/example secrets, raw error responses, request body buffering, and additional security contract mappings.
- Surface saved audit state, generated oracle contracts, and proof manifests directly in CLI output.

## yieldOS v0.12.0 - 2026-05-10

- Add enterprise-grade productization controls for install trust, policy integrity, credential authorization, audit events, provider egress, evidence classification, governance, and runtime module boundaries.

## yieldOS v0.11.1 - 2026-05-10

- Harden code-audit coverage for docs/example secrets, raw error responses, and unbounded request body buffering.
- Add contract-only oracle mappings for MCP quota, tenant scope, and transactional replace invariants.

## yieldOS v0.11.0 - 2026-05-09

- Add policy-validated team agent packs for approved skills, MCPs, profiles, and playbooks.
- Generate native Claude Code, Codex, Cursor, GitHub Copilot, and Windsurf guidance with pack locks and reports.
- Add landing-page agent pack builder that downloads a `yield.agent-pack.yaml` manifest.

## yieldOS v0.10.1 - 2026-05-09

- Add animated local pentest dashboard with explicit audio unlock.
- Expose dashboard start, status, and stop through yieldos-pentest.
- Keep SessionStart dashboard launch opt-in, harden serving, and ignore runtime artifacts.

## yieldOS v0.8.1 - 2026-05-09

- Add detached pentest launch/watch/stop commands with project-local live logs.
- Surface pentest red/blue events in Claude Code chat via JSONL and markdown diff blocks.
- Keep SessionStart pentest auto-launch opt-in instead of default to avoid surprise project edits.

## yieldOS v0.6.1 - 2026-05-09

- Add preview-first /yieldos:init instructions for AGENTS.md and CLAUDE.md.
- Add explicit /yieldos:pentest red-team and blue-team loop with persistent project memory and colored terminal feed.
- Harden pentest edit application and command parsing for safer project-local operation.

## yieldOS v0.5.0 - 2026-05-09

- Add pen-test hardening for credential authorization, plugin self-defense, skills/MCP policies, race handling, and npm provenance signals.
- Add cross-platform yieldOS CI coverage for plugin and policy changes.

## yieldOS v0.4.1 - 2026-05-09

- Add on-demand yieldOS audit command.
- Expose yieldos-audit executable and /yieldos:audit command.
- Log sanitized audit summaries to security/audit-events.md.

## yieldOS v0.4.0 - 2026-05-09

- Add commit/push code-audit loop with deterministic red-team and blue-team fixes
- Add optional local Claude/Codex agent review and patch validation for code audit
- Add terminal presenter for colored human labels while preserving exact machine-readable verdicts
- Add Next.js yieldOS landing app with CI validation

## yieldOS v0.3.6 - 2026-05-09

- Add root /policy as the online source of truth for yieldOS runtime policy refreshes.
- Validate root policy files in plugin-check.
- Document the online policy refresh and offline fallback path.

## yieldOS v0.3.5 - 2026-05-09

- Handle credential-looking prompts with a no-echo security directive instead of decision:block to avoid harness reprinting the original prompt.
- Detect secret-looking variable assignments with arbitrary or non-ASCII values.
- Add a guided .env remediation panel and surface authorized credential-read stamps.

## yieldOS v0.3.1 - 2026-05-09

- Block credential-looking prompts before they reach the model.
- Gate Read access to .env and other credentials paths behind an exact user authorization phrase.
- Add red diff alert panels with ASCII art and redacted credential previews.

## yieldOS v0.2.8 - 2026-05-09

- Add self-update command for Claude Code.
- Add release helper, changelog, and tag-driven GitHub Release workflow.

## yieldOS v0.2.7 - 2026-05-09

- Add colored shield stamps for allowed, blocked, optimized, and suggestion verdicts.
- Surface hook-specific context so Claude Code can show the exact yieldOS stamp after tool calls.
- Keep marketplace and plugin manifests aligned for Claude Code update detection.
