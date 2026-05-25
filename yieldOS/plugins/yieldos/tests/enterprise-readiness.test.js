'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const agentPack = require('../scripts/agent-pack-command');
const enterpriseReadiness = require('../scripts/enterprise-readiness');

function tmpProject() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'yieldos-enterprise-readiness-'));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function writeEnterprisePack(root) {
  writeJson(path.join(root, 'org-overlay.json'), {
    version: 1,
    kind: 'yieldos.org-overlay',
    minimumMode: 'enterprise',
    requireOracles: ['agent-pack-lock'],
  });
  fs.writeFileSync(path.join(root, 'yield.agent-pack.yaml'), `
version: 0.1
kind: yield.agent-pack
name: enterprise-pack
orgOverlay: org-overlay.json
profiles:
  - secrets-safe
agents:
  claude-code:
    enabled: true
oracles:
  include:
    - agent-pack-lock
`);
}

function writeStandardPack(root) {
  fs.writeFileSync(path.join(root, 'yield.agent-pack.yaml'), `
version: 0.1
kind: yield.agent-pack
name: standard-pack
profiles:
  - secrets-safe
agents:
  claude-code:
    enabled: true
oracles:
  include:
    - agent-pack-lock
`);
}

function enterpriseConfig(overrides = {}) {
  return {
    mode: 'enterprise',
    orgOverlay: {
      kind: 'yieldos.org-overlay',
      version: 1,
      minimumMode: 'enterprise',
      requireOracles: ['agent-pack-lock'],
      ...overrides.orgOverlay,
    },
    ...overrides,
  };
}

test('requiresPackLock is false unless enterprise overlay requires agent-pack-lock', () => {
  assert.equal(enterpriseReadiness.requiresPackLock({ mode: 'standard', orgOverlay: { requireOracles: ['agent-pack-lock'] } }), false);
  assert.equal(enterpriseReadiness.requiresPackLock({ mode: 'enterprise', orgOverlay: { requireOracles: [] } }), false);
  assert.equal(enterpriseReadiness.requiresPackLock({ mode: 'enterprise', orgOverlay: null }), false);
});

test('requiresPackLock is true for enterprise overlay requiring agent-pack-lock', () => {
  assert.equal(enterpriseReadiness.requiresPackLock(enterpriseConfig()), true);
});

test('checkEnterpriseReadiness fails when required pack lock is not checked', () => {
  const root = tmpProject();
  writeEnterprisePack(root);

  const result = enterpriseReadiness.checkEnterpriseReadiness(root, enterpriseConfig());

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'pack-lock-not-checked');
  assert.match(result.message, /pack lock required but not checked/);
});

test('checkEnterpriseReadiness passes after pack write creates active files and lock', () => {
  const root = tmpProject();
  writeEnterprisePack(root);
  const written = agentPack.runPack(root, ['write', '--pack', 'yield.agent-pack.yaml']);

  const result = enterpriseReadiness.checkEnterpriseReadiness(root, enterpriseConfig());

  assert.equal(written.exitCode, 0);
  assert.equal(result.ok, true);
  assert.equal(result.status, 'verified');
});

test('checkEnterpriseReadiness rejects a lock that does not carry enterprise overlay metadata', () => {
  const root = tmpProject();
  writeStandardPack(root);
  const written = agentPack.runPack(root, ['write', '--pack', 'yield.agent-pack.yaml']);

  const result = enterpriseReadiness.checkEnterpriseReadiness(root, enterpriseConfig());

  assert.equal(written.exitCode, 0);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'pack-lock-metadata-mismatch');
  assert.match(result.message, /enterprise pack lock/);
  assert.equal(result.repairCommand, 'fix yield.agent-pack.yaml, then run yieldos-pack write --pack yield.agent-pack.yaml');
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand(result.repairCommand), false);
});

test('checkEnterpriseReadiness reports missing pack manifests with an actionable bootstrap step', () => {
  const root = tmpProject();

  const result = enterpriseReadiness.checkEnterpriseReadiness(root, enterpriseConfig());

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'pack-manifest-missing');
  assert.match(result.message, /yield.agent-pack.yaml/);
  assert.match(result.repairCommand, /create yield.agent-pack.yaml/);
});

test('checkEnterpriseReadiness reports invalid pack manifests separately from unchecked locks', () => {
  const root = tmpProject();
  fs.writeFileSync(path.join(root, 'yield.agent-pack.yaml'), 'not:\n  - valid:\n    bad\n');

  const result = enterpriseReadiness.checkEnterpriseReadiness(root, enterpriseConfig());

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'pack-manifest-invalid');
  assert.match(result.message, /yieldOS pack error/);
  assert.match(result.repairCommand, /fix yield.agent-pack.yaml/);
});

test('checkEnterpriseReadiness treats missing pack org overlays as invalid pack setup', () => {
  const root = tmpProject();
  fs.writeFileSync(path.join(root, 'yield.agent-pack.yaml'), `
version: 0.1
kind: yield.agent-pack
name: missing-overlay
orgOverlay: missing-org-overlay.json
profiles:
  - secrets-safe
agents:
  claude-code:
    enabled: true
oracles:
  include:
    - agent-pack-lock
`);

  const result = enterpriseReadiness.checkEnterpriseReadiness(root, enterpriseConfig());

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'pack-manifest-invalid');
  assert.match(result.message, /orgOverlay could not be loaded/);
  assert.match(result.repairCommand, /fix yield.agent-pack.yaml/);
});

test('isEnterpriseSetupCommand allows only setup and verification commands', () => {
  const root = tmpProject();
  writeEnterprisePack(root);
  const config = enterpriseConfig();

  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-pack verify --require-lock --pack yield.agent-pack.yaml'), true);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-pack write --pack yield.agent-pack.yaml', { projectRoot: root, runtimeConfig: config }), true);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-config show'), true);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-config validate'), true);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-doctor --next'), true);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-config init --write --force'), false);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('yieldos-doctor --next > .yieldos/config.json'), false);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand('npm install left-pad'), false);
});

test('isEnterpriseSetupCommand rejects pack writes that do not match active enterprise overlay', () => {
  const root = tmpProject();
  writeStandardPack(root);

  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand(
    'yieldos-pack write --pack yield.agent-pack.yaml',
    { projectRoot: root, runtimeConfig: enterpriseConfig() },
  ), false);
  assert.equal(enterpriseReadiness.isEnterpriseSetupCommand(
    'yieldos-pack write --pack other.agent-pack.yaml',
    { projectRoot: root, runtimeConfig: enterpriseConfig() },
  ), false);
});

test('shouldGateTool skips reads and setup commands but gates write-capable actions', () => {
  const root = tmpProject();
  writeEnterprisePack(root);

  assert.equal(enterpriseReadiness.shouldGateTool({ tool_name: 'Read', tool_input: {} }), false);
  assert.equal(enterpriseReadiness.shouldGateTool({
    tool_name: 'Bash',
    tool_input: { command: 'yieldos-pack verify --require-lock --pack yield.agent-pack.yaml' },
  }), false);
  assert.equal(enterpriseReadiness.shouldGateTool({
    tool_name: 'Bash',
    tool_input: { command: 'yieldos-pack write --pack yield.agent-pack.yaml' },
  }, { projectRoot: root, runtimeConfig: enterpriseConfig() }), false);
  assert.equal(enterpriseReadiness.shouldGateTool({
    tool_name: 'Bash',
    tool_input: { command: 'npm install left-pad' },
  }), true);
  assert.equal(enterpriseReadiness.shouldGateTool({ tool_name: 'Write', tool_input: {} }), true);
  assert.equal(enterpriseReadiness.shouldGateTool({ tool_name: 'Edit', tool_input: {} }), true);
});
