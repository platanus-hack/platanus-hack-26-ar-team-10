'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const transitive = require('../scripts/transitive-auditor');

function tmpProject() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'yieldos-transitive-'));
}

function writePackageLock(root, deps) {
  const packages = { '': { name: 'demo', version: '1.0.0' } };
  for (const dep of deps) {
    packages[`node_modules/${dep.name}`] = { version: dep.version };
  }
  fs.writeFileSync(path.join(root, 'package-lock.json'), `${JSON.stringify({ lockfileVersion: 3, packages }, null, 2)}\n`);
}

test('normalizePolicyLists accepts manifest-keyed policy bundles', () => {
  const normalized = transitive.normalizePolicyLists({
    'allowlist.json': { entries: [{ key: 'npm:safe-pkg@1.0.0' }] },
    'denylist.json': { entries: [{ key: 'npm:bad-pkg' }] },
  });

  assert.deepEqual(normalized.allowlist.entries.map((entry) => entry.key), ['npm:safe-pkg@1.0.0']);
  assert.deepEqual(normalized.denylist.entries.map((entry) => entry.key), ['npm:bad-pkg']);
});

test('audit applies manifest-keyed denylist before registry or OSV checks', async () => {
  const root = tmpProject();
  writePackageLock(root, [{ name: 'bad-pkg', version: '1.2.3' }]);

  const result = await transitive.audit(root, null, {
    'denylist.json': { entries: [{ key: 'npm:bad-pkg' }] },
  }, {
    osv: false,
    fetchPublishDate() {
      throw new Error('registry should not be called for denylisted package');
    },
  });

  assert.deepEqual(result.denylisted, ['bad-pkg@1.2.3']);
  assert.equal(result.complete, true);
});

test('audit applies manifest-keyed allowlist before registry or OSV checks', async () => {
  const root = tmpProject();
  writePackageLock(root, [{ name: 'safe-pkg', version: '1.0.0' }]);

  const result = await transitive.audit(root, null, {
    'allowlist.json': { entries: [{ key: 'npm:safe-pkg@1.0.0' }] },
  }, {
    osv: false,
    fetchPublishDate() {
      throw new Error('registry should not be called for allowlisted package');
    },
  });

  assert.deepEqual(result.whitelisted, ['safe-pkg@1.0.0']);
  assert.equal(result.complete, true);
});
