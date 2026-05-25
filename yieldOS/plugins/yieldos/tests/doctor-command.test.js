'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const doctor = require('../scripts/doctor-command');
const agentPack = require('../scripts/agent-pack-command');

const PLUGIN_ROOT = path.resolve(__dirname, '..');
const PLUGIN_VERSION = require('../.claude-plugin/plugin.json').version;

function tmpProject() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'yieldos-doctor-'));
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function tmpRepo() {
  const root = tmpProject();
  git(root, ['init', '-b', 'main']);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test User']);
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = {};\n');
  git(root, ['add', 'app.js']);
  git(root, ['commit', '-m', 'initial']);
  return root;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function writeEnterpriseRuntime(root) {
  writeJson(path.join(root, 'org-overlay.json'), {
    version: 1,
    kind: 'yieldos.org-overlay',
    minimumMode: 'enterprise',
    requireOracles: ['agent-pack-lock'],
  });
  writeJson(path.join(root, '.yieldos', 'config.json'), {
    version: 1,
    mode: 'standard',
    orgOverlay: 'org-overlay.json',
  });
}

function writeEnterprisePack(root) {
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

test('doctor reports default mode, missing hooks, and absent pack lock', () => {
  const root = tmpRepo();
  const result = doctor.runDoctor(root, [], { pluginRoot: PLUGIN_ROOT, env: {} });

  assert.equal(result.exitCode, 0);
  assert.match(result.message, new RegExp(`plugin version: ${PLUGIN_VERSION.replaceAll('.', '\\.')}`));
  assert.match(result.message, /global policy version: 0\.5\.0/);
  assert.match(result.message, /effective mode: standard/);
  assert.match(result.message, /org overlay: none/);
  assert.match(result.message, /git hooks: missing pre-commit, pre-push/);
  assert.match(result.message, /pack lock: absent/);
});

test('doctor reports org overlay hash and enterprise effective mode', () => {
  const root = tmpRepo();
  fs.writeFileSync(path.join(root, 'org-overlay.json'), `${JSON.stringify({
    version: 1,
    kind: 'yieldos.org-overlay',
    minimumMode: 'enterprise',
  }, null, 2)}\n`);
  fs.mkdirSync(path.join(root, '.yieldos'), { recursive: true });
  fs.writeFileSync(path.join(root, '.yieldos', 'config.json'), `${JSON.stringify({
    version: 1,
    mode: 'standard',
    orgOverlay: 'org-overlay.json',
  }, null, 2)}\n`);

  const result = doctor.runDoctor(root, [], { pluginRoot: PLUGIN_ROOT, env: {} });

  assert.equal(result.exitCode, 0);
  assert.match(result.message, /effective mode: enterprise/);
  assert.match(result.message, /org overlay: sha256:/);
});

test('doctor reports blocked enterprise pack lock and exact next action', () => {
  const root = tmpRepo();
  writeEnterpriseRuntime(root);
  writeEnterprisePack(root);

  const result = doctor.runDoctor(root, ['--next'], { pluginRoot: PLUGIN_ROOT, env: {} });

  assert.equal(result.exitCode, 0);
  assert.match(result.message, /enterprise pack lock: blocked/);
  assert.match(result.message, /yieldos-pack verify --require-lock --pack yield\.agent-pack\.yaml/);
});

test('doctor reports missing enterprise pack manifests without pretending verify can repair them', () => {
  const root = tmpRepo();
  writeEnterpriseRuntime(root);

  const result = doctor.runDoctor(root, ['--next'], { pluginRoot: PLUGIN_ROOT, env: {} });

  assert.equal(result.exitCode, 0);
  assert.match(result.message, /enterprise pack lock: blocked/);
  assert.match(result.message, /create yield\.agent-pack\.yaml/);
  assert.doesNotMatch(result.message, /Required enterprise pack lock: yieldos-pack verify --require-lock/);
});

test('doctor reports verified enterprise pack lock after pack write', () => {
  const root = tmpRepo();
  writeEnterpriseRuntime(root);
  writeEnterprisePack(root);
  const written = agentPack.runPack(root, ['write', '--pack', 'yield.agent-pack.yaml']);

  const result = doctor.runDoctor(root, [], { pluginRoot: PLUGIN_ROOT, env: {} });

  assert.equal(written.exitCode, 0);
  assert.equal(result.exitCode, 0);
  assert.match(result.message, /enterprise pack lock: verified/);
});

test('doctor --next reports exact first-run actions without overclaiming', () => {
  const root = tmpRepo();
  const result = doctor.runDoctor(root, ['--next'], { pluginRoot: PLUGIN_ROOT, env: { PATH: '' } });

  assert.equal(result.exitCode, 0);
  assert.match(result.message, /Next actions:/);
  assert.match(result.message, /yieldos-git-hooks install/);
  assert.match(result.message, /yieldos-config init --write/);
  assert.match(result.message, /yieldos-audit setup --check/);
  assert.match(result.message, /audit unavailable until setup/);
  assert.doesNotMatch(result.message, /protected everywhere|universal enforcement/i);
});

test('doctor command markdown and executable are registered', () => {
  const command = fs.readFileSync(path.join(PLUGIN_ROOT, 'commands', 'doctor.md'), 'utf8');
  const mode = fs.statSync(path.join(PLUGIN_ROOT, 'bin', 'yieldos-doctor')).mode;

  assert.equal(command.includes('allowed-tools: Bash(yieldos-doctor:*)'), true);
  assert.equal(command.includes('yieldos-doctor $ARGUMENTS'), true);
  if (process.platform !== 'win32') {
    assert.equal((mode & 0o111) !== 0, true);
  }
});
