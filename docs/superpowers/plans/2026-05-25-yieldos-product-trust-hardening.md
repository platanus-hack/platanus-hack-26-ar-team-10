# yieldOS Product Trust Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Make the v0.15 product surface trustworthy for real users by fixing configured manifest-pinned policy refresh, supply-chain audit policy lookup, demo/package truth, and first-run diagnostics.

**Architecture:** Keep the plugin dependency-free and conservative. Fix the production defects in place, then add small CLI status surfaces that reuse existing helpers instead of introducing a new product layer. Avoid expanding B2B enforcement in this branch; document the current boundary honestly.

**Tech Stack:** Node.js CommonJS plugin scripts, Node test runner, existing `scripts/build-plugin-package.mjs`, Markdown docs.

---

## File Map

- Modify: `yieldOS/plugins/yieldos/config/defaults.json`
  - Point online policy refresh at the currently reachable release repository unless overridden by environment in tests/runtime.
- Modify: `yieldOS/plugins/yieldos/scripts/policy-fetcher.js`
  - Add safe policy origin resolution with environment overrides and exportable `buildUrl` behavior for tests.
- Modify: `yieldOS/plugins/yieldos/scripts/transitive-auditor.js`
  - Normalize policy bundles that may be keyed as `allowlist.json` / `denylist.json` or legacy `allowlist` / `denylist`.
- Test: `yieldOS/plugins/yieldos/tests/transitive-auditor.test.js`
  - Cover policy bundle key normalization without network calls.
- Modify: `yieldOS/plugins/yieldos/scripts/git-hooks-command.js`
  - Add `yieldos-git-hooks status`.
- Test: `yieldOS/plugins/yieldos/tests/git-hooks-command.test.js`
  - Cover missing, installed, and unmanaged hook status.
- Modify: `yieldOS/plugins/yieldos/scripts/doctor-command.js`
  - Add `yieldos-doctor --next` with exact next actions.
- Test: `yieldOS/plugins/yieldos/tests/doctor-command.test.js`
  - Cover actionable checklist output.
- Modify: `yieldOS/plugins/yieldos/scripts/audit-command.js`
  - Add `yieldos-audit setup --check` as a non-mutating setup diagnostic.
- Test: `yieldOS/plugins/yieldos/tests/audit-command.test.js`
  - Cover missing and ready Deepsec setup checks.
- Modify: `yieldOS/plugins/yieldos/scripts/oracles/demo-command.js`
  - Generate the missing-auth demo fixture in temp when repo fixtures are unavailable.
- Modify: `scripts/build-plugin-package.mjs`
  - Ship `yieldos-oracle-demo`, `commands/oracle-demo.md`, and `demo-command.js`; still exclude tests, benchmark code, and fixture directories.
- Test: `scripts/build-plugin-package.test.mjs`
  - Assert installed package includes the demo command but not vulnerable fixture directories.
- Modify: `yieldOS/docs/23-oracle-evals.md`, `yieldOS/docs/25-oracle-contract-catalog.md`, `benchmarks/README.md`, `README.md`
  - Align current oracle coverage counts and demo/package boundary.

---

## Critical-Thinking Check

**Verdict:** Proceed, but keep scope to production-trust defects and first-run UX; do not implement speculative enterprise features in this branch.

**Strongest assumptions:**
- Fixing trust defects improves product value more than adding new policy categories.
- The current release repo, `platanus-hack/platanus-hack-26-ar-team-10`, is acceptable as a transitional manifest-pinned fetch source until a permanent yieldOS-owned repo exists.
- Shipping a self-contained demo generator is safer than shipping vulnerable fixture files.

**Main risks:**
- Accidentally broadening the public claim from scoped evidence to whole-repo security.
- Introducing online policy behavior that cannot be reliably tested in CI.
- Creating a CLI checklist that becomes stale or over-prescriptive.

**Counterargument:** We could stop after docs and leave the product as shipped-cache only. That avoids origin risk, but it undermines the configured manifest-pinned policy refresh the product already advertises.

**Required evidence:**
- Focused tests fail before implementation and pass after.
- `build-plugin-package` still excludes fixtures/tests but includes demo command entrypoints.
- `yieldos-oracle-demo missing-auth` works from source and package build.
- `yieldos-git-hooks status`, `yieldos-doctor --next`, and `yieldos-audit setup --check` produce human-readable output.
- `https://raw.githubusercontent.com/platanus-hack/platanus-hack-26-ar-team-10/main/policy/manifest.json` is reachable and still passes pinned-manifest verification.

**Recommended move:** Implement this branch, then follow with a separate enterprise overlay enforcement branch.

---

### Task 1: Policy Origin And Transitive Policy Lookup

**Files:**
- Modify: `yieldOS/plugins/yieldos/config/defaults.json`
- Modify: `yieldOS/plugins/yieldos/scripts/policy-fetcher.js`
- Modify: `yieldOS/plugins/yieldos/scripts/transitive-auditor.js`
- Test: `yieldOS/plugins/yieldos/tests/transitive-auditor.test.js`
- Test: existing root policy tests

- [x] **Step 1: Write failing tests**

Add tests that prove policy bundles keyed by `allowlist.json` / `denylist.json` are honored by both the helper and the full `audit()` path:

```js
test('normalizePolicyLists accepts manifest-keyed policy bundles', () => {
  const normalized = transitive.normalizePolicyLists({
    'allowlist.json': { entries: [{ key: 'npm:safe-pkg@1.0.0' }] },
    'denylist.json': { entries: [{ key: 'npm:bad-pkg' }] },
  });

  assert.deepEqual(normalized.allowlist.entries.map((entry) => entry.key), ['npm:safe-pkg@1.0.0']);
  assert.deepEqual(normalized.denylist.entries.map((entry) => entry.key), ['npm:bad-pkg']);
});
```

Add a policy URL test that verifies the default online URL points at the current source repo and supports environment overrides.
The default URL must resolve to:

```text
https://raw.githubusercontent.com/platanus-hack/platanus-hack-26-ar-team-10/main/policy/manifest.json
```

- [x] **Step 2: Run RED**

Run:

```bash
cd yieldOS/plugins/yieldos && node --test tests/transitive-auditor.test.js tests/policy-fetcher.test.js
cd /Users/estevito/Desktop/vibeOS && node --test scripts/policy-check.test.mjs
```

Expected: the new transitive test fails because `normalizePolicyLists` is missing or not used.

- [x] **Step 3: Implement**

Add a small normalizer in `transitive-auditor.js`:

```js
function normalizePolicyLists(policy = {}) {
  return {
    allowlist: policy.allowlist || policy['allowlist.json'] || { entries: [] },
    denylist: policy.denylist || policy['denylist.json'] || { entries: [] },
  };
}
```

Use it inside `audit()`. Update policy fetch origin resolution so defaults are reachable and environment overrides can be tested without network.
Implement policy origin as pure helpers:

```js
function resolvePolicyOrigin({ env = process.env, defaults = DEFAULTS.policy } = {}) {
  return {
    repo: env.YIELDOS_POLICY_REPO || defaults.repo,
    branch: env.YIELDOS_POLICY_BRANCH || defaults.branch,
    path: env.YIELDOS_POLICY_PATH || defaults.path,
    rawUrlTemplate: env.YIELDOS_POLICY_RAW_URL_TEMPLATE || defaults.raw_url_template,
  };
}
```

Reject origin parts containing whitespace, `..`, or URL-control characters.

- [x] **Step 4: Run GREEN**

Run:

```bash
cd yieldOS/plugins/yieldos && node --test tests/transitive-auditor.test.js tests/policy-fetcher.test.js
cd /Users/estevito/Desktop/vibeOS && node --test scripts/policy-check.test.mjs scripts/generate-policy-manifest.test.mjs
```

Expected: all listed tests pass.

---

### Task 2: First-Run CLI Diagnostics

**Files:**
- Modify: `yieldOS/plugins/yieldos/scripts/git-hooks-command.js`
- Modify: `yieldOS/plugins/yieldos/scripts/doctor-command.js`
- Modify: `yieldOS/plugins/yieldos/scripts/audit-command.js`
- Test: `yieldOS/plugins/yieldos/tests/git-hooks-command.test.js`
- Test: `yieldOS/plugins/yieldos/tests/doctor-command.test.js`
- Test: `yieldOS/plugins/yieldos/tests/audit-command.test.js`

- [x] **Step 1: Write failing tests**

Add tests for:
- `yieldos-git-hooks status` returns missing hooks in a fresh repo.
- `yieldos-git-hooks status` returns installed after `install`.
- `yieldos-git-hooks status` returns unmanaged for a pre-existing non-yieldOS hook and "not a git repo" outside Git.
- `yieldos-doctor --next` includes exact next commands for missing hooks/config/Deepsec.
- `yieldos-audit setup --check` exits 0 and explains missing Deepsec without docs.
- `yieldos-audit setup --check` does not write `security/audit-events.md`.

- [x] **Step 2: Run RED**

Run:

```bash
cd yieldOS/plugins/yieldos && node --test tests/git-hooks-command.test.js tests/doctor-command.test.js tests/audit-command.test.js
```

Expected: new tests fail with unknown command/option or missing checklist content.

- [x] **Step 3: Implement**

Add focused helpers:
- `git-hooks-command.statusHooks(repo)` for status data and rendering.
- `doctor-command.renderNextActions()` using existing hook/config/pack/audit status.
- `audit-command.setupCheckResult()` preserving existing `setup` failure behavior.
Output must avoid overclaiming:
- missing hooks: say `not installed`, not "unprotected everywhere".
- missing Deepsec: say `audit unavailable until setup`, not "YieldOS unavailable".
- Codex/plain shell enforcement: only through installed Git hooks or CI.

- [x] **Step 4: Run GREEN**

Run:

```bash
cd yieldOS/plugins/yieldos && node --test tests/git-hooks-command.test.js tests/doctor-command.test.js tests/audit-command.test.js
```

Expected: all listed tests pass.

---

### Task 3: Installed Oracle Demo Truth

**Files:**
- Modify: `yieldOS/plugins/yieldos/scripts/oracles/demo-command.js`
- Modify: `scripts/build-plugin-package.mjs`
- Modify: `scripts/build-plugin-package.test.mjs`
- Test: existing `yieldOS/plugins/yieldos/tests/cdsc.test.js`

- [x] **Step 1: Write failing tests**

Update package test so the installed package includes:

```js
assert.equal(fs.existsSync(path.join(outDir, 'bin/yieldos-oracle-demo')), true);
assert.equal(fs.existsSync(path.join(outDir, 'commands/oracle-demo.md')), true);
assert.equal(fs.existsSync(path.join(outDir, 'scripts/oracles/demo-command.js')), true);
assert.equal(fs.existsSync(path.join(outDir, 'examples/oracle-demo/fixture')), false);
```

Add a package smoke that builds to a temp dir, runs the packaged `bin/yieldos-oracle-demo missing-auth`, and asserts it exits 0 without any `examples/oracle-demo/fixture` directory in the package.

- [x] **Step 2: Run RED**

Run:

```bash
node --test scripts/build-plugin-package.test.mjs
cd /Users/estevito/Desktop/vibeOS/yieldOS/plugins/yieldos && node --test tests/cdsc.test.js
```

Expected: package test fails because demo files are currently excluded.

- [x] **Step 3: Implement**

Remove demo entrypoints from `EXCLUDED_PATHS`, keep fixture directories excluded, and make `demo-command.js` generate the small missing-auth fixture when repo fixtures are unavailable.

- [x] **Step 4: Run GREEN**

Run:

```bash
node --test scripts/build-plugin-package.test.mjs
cd /Users/estevito/Desktop/vibeOS/yieldOS/plugins/yieldos && node --test tests/cdsc.test.js
```

Expected: package test passes and existing CDSC tests still pass.

---

### Task 4: Docs And Claim Boundary

**Files:**
- Modify: `README.md`
- Modify: `yieldOS/docs/23-oracle-evals.md`
- Modify: `yieldOS/docs/25-oracle-contract-catalog.md`
- Modify: `benchmarks/README.md`

- [x] **Step 1: Update counts from live catalog**

Use:

```bash
yieldOS/plugins/yieldos/bin/yieldos-oracle contracts --json > /tmp/yieldos-contracts.json
node -e "const fs=require('fs'); const items=JSON.parse(fs.readFileSync('/tmp/yieldos-contracts.json','utf8')); const by={}; for (const x of items) by[x.status]=(by[x.status]||0)+1; console.log({total:items.length, by});"
```

Expected current counts: total `38`, `active-adapter: 4`, `active-demo: 1`, `contract-only: 33`.

- [x] **Step 2: Patch docs**

Update public docs to state:
- The installed plugin ships the oracle demo command without vulnerable fixture directories.
- A scoped oracle pass is not whole-repo security.
- Coverage counts are current and contract-only entries are backlog, not product claims.
- Runtime policy refreshes from the configured manifest-pinned policy origin; the transitional fetch default is `platanus-hack/platanus-hack-26-ar-team-10` until the permanent yieldOS-owned policy repository exists.

- [x] **Step 3: Verify docs references**

Run:

```bash
rg -n "35 total|21 contract-only|24 contract-only|3 active-adapter|yieldos/yieldos|runtime policy refreshes from /policy" README.md yieldOS/docs benchmarks/README.md yieldOS/plugins/yieldos/config/defaults.json
```

Expected: no stale 35/21/24/3 coverage counts remain; oracle demo wording is consistent.

---

### Task 5: Final Validation And Code Review

**Files:**
- No new production files unless required by tests.

- [x] **Step 1: Run focused tests**

Run:

```bash
cd /Users/estevito/Desktop/vibeOS/yieldOS/plugins/yieldos && node --test tests/transitive-auditor.test.js tests/policy-fetcher.test.js tests/git-hooks-command.test.js tests/doctor-command.test.js tests/audit-command.test.js tests/cdsc.test.js
cd /Users/estevito/Desktop/vibeOS && node --test scripts/build-plugin-package.test.mjs scripts/policy-check.test.mjs scripts/generate-policy-manifest.test.mjs
```

- [x] **Step 2: Run product smoke commands**

Run:

```bash
yieldOS/plugins/yieldos/bin/yieldos-git-hooks status
yieldOS/plugins/yieldos/bin/yieldos-doctor --next
yieldOS/plugins/yieldos/bin/yieldos-audit setup --check
yieldOS/plugins/yieldos/bin/yieldos-oracle-demo missing-auth
node -e "const https=require('https'); https.get('https://raw.githubusercontent.com/platanus-hack/platanus-hack-26-ar-team-10/main/policy/manifest.json',(res)=>{console.log(res.statusCode); res.resume();})"
```

- [x] **Step 3: Run release safety checks**

Run:

```bash
node scripts/policy-check.mjs
node scripts/plugin-check.mjs
npm run test:plugin
```

- [x] **Step 4: Code review**

Review:
- No new broad abstraction.
- No network calls in tests.
- No demo vulnerable fixture files shipped.
- No claim that contract-only templates are runnable.
- CLI non-zero human errors go to stderr.
