'use strict';

const fs = require('node:fs');

const REQUIRED_PACK_LOCK_ORACLE = 'agent-pack-lock';
const DEFAULT_PACK_PATH = 'yield.agent-pack.yaml';
const WRITE_CAPABLE_TOOLS = new Set(['Bash', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
let agentPack;

function runtimeConfigValue(value = {}) {
  return value.config || value;
}

function requiresPackLock(value = {}) {
  const config = runtimeConfigValue(value);
  const requiredOracles = config.orgOverlay?.requireOracles || [];
  return config.mode === 'enterprise' && requiredOracles.includes(REQUIRED_PACK_LOCK_ORACLE);
}

function checkEnterpriseReadiness(projectRoot, value = {}, options = {}) {
  const config = runtimeConfigValue(value);
  if (!requiresPackLock(config)) {
    return { ok: true, active: false, status: 'not-required' };
  }

  const packPath = options.packPath || DEFAULT_PACK_PATH;
  const result = getAgentPack().runPack(projectRoot, ['verify', '--require-lock', '--pack', packPath], options.agentPackOptions || options);
  if (result.exitCode === 0) {
    const metadata = verifyEnterpriseLockMetadata(result, config);
    if (!metadata.ok) {
      const repairCommand = packMatchesEnterpriseConfig(packPath, {
        projectRoot,
        runtimeConfig: config,
        agentPackOptions: options.agentPackOptions || options,
      })
        ? `yieldos-pack write --pack ${packPath} --force`
        : `fix ${packPath}, then run yieldos-pack write --pack ${packPath}`;
      return {
        ok: false,
        active: true,
        reason: 'pack-lock-metadata-mismatch',
        status: 'blocked',
        message: metadata.message,
        repairCommand,
      };
    }
    return {
      ok: true,
      active: true,
      status: 'verified',
      message: singleLine(result.message),
      verification: result.verification || null,
    };
  }

  return {
    ok: false,
    active: true,
    ...classifyReadinessFailure(result.message, packPath),
    status: 'blocked',
    message: singleLine(result.message),
  };
}

function verifyEnterpriseLockMetadata(result, config) {
  const lockFile = (result.files || []).find((file) => file.label === 'pack_lock');
  if (!lockFile || !fs.existsSync(lockFile.absolutePath)) {
    return { ok: false, message: 'enterprise pack lock metadata could not be read' };
  }

  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockFile.absolutePath, 'utf8'));
  } catch (err) {
    return { ok: false, message: `enterprise pack lock metadata could not be parsed: ${err.message}` };
  }

  if (lock.effective_mode !== 'enterprise') {
    return { ok: false, message: 'enterprise pack lock must record effective_mode enterprise' };
  }
  if (!Array.isArray(lock.required_oracles) || !lock.required_oracles.includes(REQUIRED_PACK_LOCK_ORACLE)) {
    return { ok: false, message: `enterprise pack lock must record required oracle ${REQUIRED_PACK_LOCK_ORACLE}` };
  }
  if (config.orgOverlay?.sha256 && lock.org_overlay_sha256 !== config.orgOverlay.sha256) {
    return { ok: false, message: 'enterprise pack lock org overlay hash does not match runtime config' };
  }

  return { ok: true };
}

function classifyReadinessFailure(message, packPath) {
  const text = String(message || '');
  if (/ENOENT|no such file or directory|cannot find/i.test(text) && text.includes(packPath)) {
    return {
      reason: 'pack-manifest-missing',
      repairCommand: `create ${packPath}, then run yieldos-pack write --pack ${packPath}`,
    };
  }
  if (/pack lock required but not checked/i.test(text)) {
    return {
      reason: 'pack-lock-not-checked',
      repairCommand: `yieldos-pack verify --require-lock --pack ${packPath}`,
    };
  }
  if (/pack lock|generated file|metadata mismatch|hash mismatch|stale/i.test(text)) {
    return {
      reason: 'pack-lock-stale',
      repairCommand: `yieldos-pack write --pack ${packPath} --force`,
    };
  }
  return {
    reason: 'pack-manifest-invalid',
    repairCommand: `fix ${packPath}, then run yieldos-pack write --pack ${packPath}`,
  };
}

function shouldGateTool(input = {}, options = {}) {
  const tool = input.tool_name;
  if (!WRITE_CAPABLE_TOOLS.has(tool)) return false;
  if (tool === 'Bash' && isEnterpriseSetupCommand(input.tool_input?.command || '', options)) return false;
  return true;
}

function isEnterpriseSetupCommand(command = '', options = {}) {
  const normalized = String(command || '').trim().replace(/\s+/g, ' ');
  if (!normalized || /[;&|`$()<>]/.test(normalized)) return false;

  const parts = normalized.split(' ');
  const executable = parts.shift();
  if (executable === 'yieldos-config') return isReadOnlyConfigCommand(parts);
  if (executable === 'yieldos-doctor') return true;
  if (executable !== 'yieldos-pack') return false;
  return isAllowedPackSetupCommand(parts, options);
}

function singleLine(value) {
  return String(value || '').split(/\r?\n/)[0];
}

function isReadOnlyConfigCommand(args) {
  if (args.includes('--write') || args.includes('--force')) return false;
  const command = args[0] && !args[0].startsWith('--') ? args[0] : 'show';
  if (!['show', 'validate', 'help'].includes(command)) return false;
  const rest = command === args[0] ? args.slice(1) : args;
  return rest.every((arg) => arg === '--help' || arg === '-h');
}

function isAllowedPackSetupCommand(args, options = {}) {
  const parsed = parsePackSetupArgs(args);
  if (!parsed.valid) return false;
  if (parsed.action === 'help') return true;
  if (parsed.packPath !== DEFAULT_PACK_PATH) return false;
  if (parsed.action === 'preview') return true;
  if (parsed.action === 'verify') return parsed.requireLock;
  if (parsed.action === 'write') return packMatchesEnterpriseConfig(parsed.packPath, options);
  return false;
}

function parsePackSetupArgs(inputArgs = []) {
  const args = [...inputArgs];
  const parsed = {
    action: 'preview',
    packPath: DEFAULT_PACK_PATH,
    requireLock: false,
    valid: true,
  };

  if (args[0] && !args[0].startsWith('--')) {
    const action = args.shift();
    if (action === 'help') parsed.action = 'help';
    else if (['preview', 'write', 'verify'].includes(action)) parsed.action = action;
    else parsed.valid = false;
  }

  while (parsed.valid && args.length > 0) {
    const arg = args.shift();
    if (arg === '--pack') {
      const value = args.shift();
      if (!value || value.startsWith('--')) parsed.valid = false;
      else parsed.packPath = value;
    } else if (arg === '--write') {
      parsed.action = 'write';
    } else if (arg === '--verify') {
      parsed.action = 'verify';
    } else if (arg === '--require-lock') {
      parsed.requireLock = true;
    } else if (arg === '--force') {
      continue;
    } else if (arg === '--help' || arg === '-h') {
      parsed.action = 'help';
    } else {
      parsed.valid = false;
    }
  }

  return parsed;
}

function packMatchesEnterpriseConfig(packPath, options = {}) {
  if (!options.projectRoot || !options.runtimeConfig) return false;
  try {
    const compiled = getAgentPack().compilePack(options.projectRoot, packPath, options.agentPackOptions || options);
    if (compiled.validation.effectiveMode !== 'enterprise') return false;
    if (!(compiled.validation.requiredOracles || []).includes(REQUIRED_PACK_LOCK_ORACLE)) return false;
    const runtimeOverlayHash = runtimeConfigValue(options.runtimeConfig).orgOverlay?.sha256;
    if (runtimeOverlayHash && compiled.validation.orgOverlaySha256 !== runtimeOverlayHash) return false;
    return true;
  } catch (_) {
    return false;
  }
}

function getAgentPack() {
  if (!agentPack) agentPack = require('./agent-pack-command');
  return agentPack;
}

module.exports = {
  DEFAULT_PACK_PATH,
  REQUIRED_PACK_LOCK_ORACLE,
  checkEnterpriseReadiness,
  isEnterpriseSetupCommand,
  requiresPackLock,
  shouldGateTool,
};
