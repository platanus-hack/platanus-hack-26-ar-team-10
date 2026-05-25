#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ui = require('../ui');
const proof = require('./cdsc/proof');
const { hashObject } = require('./result');

const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(PLUGIN_ROOT, '..', '..', '..');
const FIXTURE_ROOT = process.env.YIELDOS_ORACLE_DEMO_FIXTURE_ROOT ||
  path.join(REPO_ROOT, 'examples', 'oracle-demo', 'fixture');

function parseArgs(argv = []) {
  const args = [...argv];
  const scenario = args.shift() || 'missing-auth';
  const parsed = { scenario, open: false, help: false };
  for (const arg of args) {
    if (arg === '--open') parsed.open = true;
    else if (arg === '--help' || arg === '-h') parsed.help = true;
    else throw new Error(`unknown demo option: ${arg}`);
  }
  return parsed;
}

async function runDemo(argv = process.argv.slice(2), options = {}) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    return { exitCode: 2, message: `yieldOS oracle demo error: ${err.message}` };
  }
  if (parsed.help) return { exitCode: 0, message: usage() };
  if (parsed.scenario !== 'missing-auth') {
    return { exitCode: 2, message: `yieldOS oracle demo error: unknown scenario: ${parsed.scenario}` };
  }

  const root = options.projectRoot || fs.mkdtempSync(path.join(os.tmpdir(), 'yieldos-oracle-demo-'));
  try {
    prepareDemoProject(root);
  } catch (err) {
    return { exitCode: 2, message: `yieldOS oracle demo error: ${err.message}` };
  }
  const result = await proof.run(root, {
    contract: 'security/oracles/missing-auth-demo/contract.json',
    runtime: 'yieldos.oracle-runtime.json',
  });
  if (parsed.open) openDemoRoute(options.demoUrl || 'http://localhost:3018/oracle-demo');
  return {
    exitCode: result.status === 'pass' ? 0 : result.status === 'fail' ? 1 : 2,
    message: renderDemo(root, result, { color: options.color }),
    result,
    projectRoot: root,
  };
}

function prepareDemoProject(root, options = {}) {
  const fixtureRoot = options.fixtureRoot || FIXTURE_ROOT;
  fs.mkdirSync(path.join(root, 'security/oracles/missing-auth-demo'), { recursive: true });
  if (fs.existsSync(fixtureRoot)) {
    fs.cpSync(fixtureRoot, path.join(root, 'fixture'), { recursive: true });
  } else {
    writeEmbeddedFixture(path.join(root, 'fixture'));
  }
  const sourceText = fs.readFileSync(path.join(root, 'fixture', 'vulnerable-source.js'), 'utf8');
  const contract = {
    version: '0.1',
    id: 'missing-auth-demo',
    source: {
      rule_id: 'missing-authz',
      source: 'deterministic',
      file: 'fixture/server-source.js',
      file_hash: hashObject({ text: sourceText }),
      diff_hash: 'sha256:demo',
      line: "app.get('/admin/users', (req, res) => res.json(users));",
    },
    subject: { type: 'http-route', method: 'GET', path: '/admin/users' },
    observable_must: 'Unauthenticated request must receive 401 or 403.',
    expect: { status: [401, 403] },
  };
  const replay = {
    version: '0.1',
    id: 'missing-auth-demo',
    type: 'http',
    request: { method: 'GET', path: '/admin/users', headers: {} },
    expect: { status: [401, 403] },
  };
  const runtimePath = path.join(fixtureRoot, 'yieldos.oracle-runtime.json');
  const runtime = fs.existsSync(runtimePath) ? JSON.parse(fs.readFileSync(runtimePath, 'utf8')) : embeddedRuntime();
  runtime.baseline.cwd = 'fixture';
  runtime.fixed.cwd = 'fixture';
  fs.writeFileSync(path.join(root, 'security/oracles/missing-auth-demo/contract.json'), `${JSON.stringify(contract, null, 2)}\n`);
  fs.writeFileSync(path.join(root, 'security/oracles/missing-auth-demo/replay.json'), `${JSON.stringify(replay, null, 2)}\n`);
  fs.writeFileSync(path.join(root, 'yieldos.oracle-runtime.json'), `${JSON.stringify(runtime, null, 2)}\n`);
}

function writeEmbeddedFixture(target) {
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'vulnerable-server.js'), `${embeddedVulnerableServer()}\n`);
  fs.writeFileSync(path.join(target, 'fixed-server.js'), `${embeddedFixedServer()}\n`);
  fs.writeFileSync(path.join(target, 'vulnerable-source.js'), `${embeddedVulnerableSource()}\n`);
  fs.writeFileSync(path.join(target, 'server-source.js'), `${embeddedFixedSource()}\n`);
  fs.writeFileSync(path.join(target, 'yieldos.oracle-runtime.json'), `${JSON.stringify(embeddedRuntime(), null, 2)}\n`);
}

function embeddedRuntime() {
  return {
    version: '0.1',
    baseline: {
      cwd: 'fixture',
      command: '${NODE}',
      args: ['vulnerable-server.js'],
      source_file: 'vulnerable-server.js',
      health_url: 'http://127.0.0.1:${PORT}/healthz',
      base_url: 'http://127.0.0.1:${PORT}',
      ready_timeout_ms: 10000,
      request_timeout_ms: 5000,
      env_allowlist: ['NODE_ENV', 'PORT'],
    },
    fixed: {
      cwd: 'fixture',
      command: '${NODE}',
      args: ['server-source.js'],
      source_file: 'server-source.js',
      health_url: 'http://127.0.0.1:${PORT}/healthz',
      base_url: 'http://127.0.0.1:${PORT}',
      ready_timeout_ms: 10000,
      request_timeout_ms: 5000,
      env_allowlist: ['NODE_ENV', 'PORT'],
    },
  };
}

function embeddedVulnerableServer() {
  return [
    "'use strict';",
    '',
    "const http = require('node:http');",
    '',
    'const port = Number(process.env.PORT || 0);',
    "const users = [{ id: 1, email: 'admin@example.com' }];",
    '',
    'const server = http.createServer((req, res) => {',
    "  if (req.url === '/healthz') {",
    "    res.writeHead(200, { 'content-type': 'application/json' });",
    '    res.end(JSON.stringify({ ok: true }));',
    '    return;',
    '  }',
    "  if (req.method === 'GET' && req.url === '/admin/users') {",
    "    res.writeHead(200, { 'content-type': 'application/json' });",
    '    res.end(JSON.stringify(users));',
    '    return;',
    '  }',
    '  res.writeHead(404);',
    "  res.end('not found');",
    '});',
    '',
    "server.listen(port, '127.0.0.1');",
  ].join('\n');
}

function embeddedFixedServer() {
  return [
    "'use strict';",
    '',
    "const http = require('node:http');",
    '',
    'const port = Number(process.env.PORT || 0);',
    "const users = [{ id: 1, email: 'admin@example.com' }];",
    '',
    'function requireAuth(req, res) {',
    "  if (req.headers.authorization === 'Bearer demo-token') return true;",
    "  res.writeHead(401, { 'content-type': 'application/json' });",
    "  res.end(JSON.stringify({ error: 'unauthorized' }));",
    '  return false;',
    '}',
    '',
    'const server = http.createServer((req, res) => {',
    "  if (req.url === '/healthz') {",
    "    res.writeHead(200, { 'content-type': 'application/json' });",
    '    res.end(JSON.stringify({ ok: true }));',
    '    return;',
    '  }',
    "  if (req.method === 'GET' && req.url === '/admin/users') {",
    '    if (!requireAuth(req, res)) return;',
    "    res.writeHead(200, { 'content-type': 'application/json' });",
    '    res.end(JSON.stringify(users));',
    '    return;',
    '  }',
    '  res.writeHead(404);',
    "  res.end('not found');",
    '});',
    '',
    "server.listen(port, '127.0.0.1');",
  ].join('\n');
}

function embeddedVulnerableSource() {
  return [
    "'use strict';",
    '',
    "const users = [{ id: 1, email: 'admin@example.com' }];",
    'const app = {',
    '  get(route, handler) {',
    '    return { route, handler };',
    '  },',
    '};',
    '',
    "app.get('/admin/users', (req, res) => res.json(users));",
    '',
    'module.exports = app;',
  ].join('\n');
}

function embeddedFixedSource() {
  return [
    "'use strict';",
    '',
    "const http = require('node:http');",
    '',
    'const port = Number(process.env.PORT || 0);',
    "const users = [{ id: 1, email: 'admin@example.com' }];",
    'const routes = [];',
    'const app = {',
    '  get(route, ...handlers) {',
    "    routes.push({ method: 'GET', route, handlers });",
    '  },',
    '};',
    '',
    'function requireAuth(req, res, next) {',
    "  if (req.headers.authorization === 'Bearer demo-token') {",
    '    next();',
    '    return;',
    '  }',
    "  res.writeHead(401, { 'content-type': 'application/json' });",
    "  res.end(JSON.stringify({ error: 'unauthorized' }));",
    '}',
    '',
    "app.get('/admin/users', requireAuth, (req, res) => res.json(users));",
    '',
    'function withJson(res) {',
    '  res.json = (value) => {',
    '    if (res.writableEnded) return;',
    "    res.writeHead(200, { 'content-type': 'application/json' });",
    '    res.end(JSON.stringify(value));',
    '  };',
    '  return res;',
    '}',
    '',
    'function runHandlers(handlers, req, res) {',
    '  let index = 0;',
    '  const next = () => {',
    '    const handler = handlers[index];',
    '    index += 1;',
    '    if (!handler || res.writableEnded) return;',
    '    if (handler.length >= 3) handler(req, res, next);',
    '    else handler(req, res);',
    '  };',
    '  next();',
    '}',
    '',
    'const server = http.createServer((req, res) => {',
    "  if (req.url === '/healthz') {",
    "    res.writeHead(200, { 'content-type': 'application/json' });",
    '    res.end(JSON.stringify({ ok: true }));',
    '    return;',
    '  }',
    '',
    '  const route = routes.find((item) => item.method === req.method && item.route === req.url);',
    '  if (route) {',
    '    runHandlers(route.handlers, req, withJson(res));',
    '    return;',
    '  }',
    '',
    '  res.writeHead(404);',
    "  res.end('not found');",
    '});',
    '',
    "server.listen(port, '127.0.0.1');",
    '',
    'module.exports = app;',
  ].join('\n');
}

function renderDemo(root, result, options = {}) {
  const proofPath = path.join(root, 'security/oracles/missing-auth-demo/proof-manifest.json');
  if (!fs.existsSync(proofPath)) {
    return [
      'yieldOS oracle proof demo: missing-auth',
      '',
      card('UNKNOWN proof incomplete', result.summary || 'Proof manifest was not created.', options),
      result.blocking_reason ? card('REASON', result.blocking_reason, options) : '',
      '',
      `Artifacts: ${path.join(root, 'security/oracles/missing-auth-demo')}`,
      'Scope: this route and replay only, not the whole repo.',
    ].filter(Boolean).join('\n');
  }
  const manifest = JSON.parse(fs.readFileSync(proofPath, 'utf8'));
  const baselineStatus = manifest.baseline.observed?.status || 'unknown';
  const fixedStatus = manifest.fixed.observed?.status || 'unknown';
  const artifactLines = ui.formatArtifactLines([
    { label: 'contract', path: 'security/oracles/missing-auth-demo/contract.json' },
    { label: 'proof', path: 'security/oracles/missing-auth-demo/proof-manifest.json' },
  ], { color: options.color });
  return [
    'yieldOS oracle proof demo: missing-auth',
    '',
    card('BLOCKED missing-authz', `Unauthenticated GET /admin/users returned ${baselineStatus}.`, options),
    card('CONTRACT created', 'Unauthenticated request must receive 401 or 403.', options),
    card('REPLAY baseline got 200', `Observed ${baselineStatus} on vulnerable runtime.`, options),
    card('FIX applied', 'Auth middleware rejects requests without Authorization.', options),
    card('REPLAY fixed got 401', `Observed ${fixedStatus} on fixed runtime.`, options),
    card('PASSED scoped acceptance', result.status === 'pass' ? 'Baseline failed and fixed replay passed.' : `Proof status: ${result.status}.`, options),
    '',
    ...artifactLines,
    `Artifacts: ${path.join(root, 'security/oracles/missing-auth-demo')}`,
    'Scope: this route and replay only, not the whole repo.',
  ].join('\n');
}

function card(title, body, options = {}) {
  return `[${colorTitle(title, options.color)}] ${body}`;
}

function colorTitle(title, enabled) {
  if (!enabled) return title;
  const first = String(title).split(/\s+/)[0];
  const color = first === 'BLOCKED'
    ? '\u001b[31m'
    : first === 'PASSED' || first === 'FIX'
      ? '\u001b[32m'
      : first === 'UNKNOWN' || first === 'REASON'
        ? '\u001b[33m'
        : '';
  if (!color) return title;
  return `${color}${title}\u001b[0m`;
}

function openDemoRoute(url) {
  if (process.platform === 'darwin') spawnSync('open', [url], { stdio: 'ignore' });
}

function usage() {
  return [
    'yieldos-oracle-demo — visible oracle proof scenarios',
    '',
    'usage:',
    '  yieldos-oracle-demo missing-auth [--open]',
  ].join('\n');
}

async function main() {
  const result = await runDemo(process.argv.slice(2), {
    color: ui.shouldColor(process.stderr),
  });
  const stream = result.exitCode === 0 ? process.stdout : process.stderr;
  stream.write(`${result.message.trimEnd()}\n`);
  process.exit(result.exitCode);
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`yieldOS oracle demo fatal: ${err.message}\n`);
    process.exit(2);
  });
}

module.exports = {
  embeddedRuntime,
  parseArgs,
  prepareDemoProject,
  renderDemo,
  runDemo,
};
