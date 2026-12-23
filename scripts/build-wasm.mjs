import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = path.join(rootDir, 'frontend', 'wrapper', 'pkg');
const wasmOut = path.join(pkgDir, 'graphite_wasm_wrapper_bg.wasm');
const jsOut = path.join(pkgDir, 'graphite_wasm_wrapper.js');
const WASM_TARGET = 'wasm32-unknown-unknown';

export function resolveWasmBindgen({
  env = process.env,
  home = homedir(),
  platform = process.platform,
  exists = existsSync,
} = {}) {
  const cargoHome = env.CARGO_HOME?.trim() || path.join(home, '.cargo');
  const cargoBin = path.join(
    cargoHome,
    'bin',
    platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen',
  );
  if (exists(cargoBin)) return cargoBin;
  return 'wasm-bindgen';
}

export function parseRustMinor(versionOutput) {
  const match = versionOutput.match(/rustc\s+(\d+)\.(\d+)\./);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]) };
}

export function readCargoLockPackageVersion(lockContent, packageName) {
  const blocks = lockContent.split(/^\[\[package\]\]\r?\n/m);
  const namePattern = new RegExp(`^name\\s*=\\s*"${packageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*$`, 'm');
  for (const block of blocks) {
    if (!namePattern.test(block)) continue;
    const versionMatch = block.match(/^version\s*=\s*"([^"]+)"\s*$/m);
    if (versionMatch) return versionMatch[1];
  }
  throw new Error(`Could not locate package "${packageName}" version in Cargo.lock.`);
}

export function parseWasmBindgenVersion(versionOutput) {
  if (typeof versionOutput !== 'string') return null;
  const match = versionOutput.match(/wasm-bindgen\s+([0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?)/);
  return match ? match[1] : null;
}

function parseToolchainSemver(name) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:$|-)/.exec(name);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareToolchainDesc(a, b) {
  const va = parseToolchainSemver(a);
  const vb = parseToolchainSemver(b);
  if (va && vb) {
    for (let i = 0; i < 3; i += 1) {
      if (va[i] !== vb[i]) return vb[i] - va[i];
    }
  }
  return b.localeCompare(a);
}

export function resolveRustToolchainPrefix({ env = process.env, exec = execFileSync } = {}) {
  if (env.RUSTUP_TOOLCHAIN) return [];
  try {
    const out = exec('rustc', ['--version'], { encoding: 'utf8' });
    const parsed = parseRustMinor(out);
    if (parsed && (parsed.major > 1 || (parsed.major === 1 && parsed.minor >= 98))) {
      return [];
    }
  } catch {
    // Fall through to rustup toolchain discovery
  }

  try {
    const list = exec('rustup', ['toolchain', 'list'], { encoding: 'utf8' });
    const candidates = list
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/)[0])
      .filter((name) => {
        const v = parseToolchainSemver(name);
        return v !== null && (v[0] > 1 || (v[0] === 1 && v[1] >= 98));
      })
      .sort(compareToolchainDesc);
    for (const candidate of candidates) {
      const targets = exec('rustup', ['target', 'list', '--installed', '--toolchain', candidate], {
        encoding: 'utf8',
      });
      if (targets.split(/\r?\n/).some((line) => line.trim() === WASM_TARGET)) {
        return [`+${candidate}`];
      }
    }
    if (candidates.length > 0) {
      return [`+${candidates[0]}`];
    }
  } catch {
    // Let cargo run normally and report any missing toolchain clearly
  }

  return [];
}

export function ensureWasmTarget({ toolchainPrefix = [], exec = execFileSync } = {}) {
  const toolchainName = toolchainPrefix[0]?.startsWith('+') ? toolchainPrefix[0].slice(1) : null;
  const toolchainArgs = toolchainName ? ['--toolchain', toolchainName] : [];

  const installedOutput = exec('rustup', ['target', 'list', '--installed', ...toolchainArgs], {
    encoding: 'utf8',
  });
  const installedTargets = installedOutput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (installedTargets.includes(WASM_TARGET)) {
    return { installed: false, target: WASM_TARGET };
  }

  console.log(
    `Installing Rust target ${WASM_TARGET}${toolchainName ? ` for toolchain ${toolchainName}` : ''}...`,
  );
  exec('rustup', ['target', 'add', WASM_TARGET, ...toolchainArgs], { stdio: 'inherit' });
  return { installed: true, target: WASM_TARGET };
}

export function ensureWasmBindgen({
  projectRoot = rootDir,
  toolchainPrefix = [],
  exec = execFileSync,
  resolveBin = resolveWasmBindgen,
  readFile = readFileSync,
} = {}) {
  const lockPath = path.join(projectRoot, 'Cargo.lock');
  const expectedVersion = readCargoLockPackageVersion(readFile(lockPath, 'utf8'), 'wasm-bindgen');

  const checkBin = (binPath) => {
    try {
      const out = exec(binPath, ['--version'], { encoding: 'utf8' });
      return parseWasmBindgenVersion(out);
    } catch {
      return null;
    }
  };

  const initialBin = resolveBin();
  const installedVersion = checkBin(initialBin);
  if (installedVersion === expectedVersion) {
    return initialBin;
  }

  console.log(
    `Installing wasm-bindgen-cli@${expectedVersion} (found ${installedVersion ?? 'none'})...`,
  );
  exec(
    'cargo',
    [
      ...toolchainPrefix,
      'install',
      '--locked',
      '--force',
      'wasm-bindgen-cli',
      '--version',
      expectedVersion,
    ],
    { cwd: tmpdir(), stdio: 'inherit' },
  );

  const resolvedAfterInstall = resolveBin();
  const verifiedVersion = checkBin(resolvedAfterInstall);
  if (verifiedVersion !== expectedVersion) {
    throw new Error(
      `Expected wasm-bindgen ${expectedVersion} after installation, got ${verifiedVersion ?? 'none'} (${resolvedAfterInstall}).`,
    );
  }
  return resolvedAfterInstall;
}

export function ensureWasm({ force = false, debug = false } = {}) {
  if (!force && existsSync(wasmOut) && existsSync(jsOut)) {
    return;
  }

  const profile = debug ? 'debug' : 'release';
  const toolchainPrefix = resolveRustToolchainPrefix();
  ensureWasmTarget({ toolchainPrefix });
  const wasmBindgenBin = ensureWasmBindgen({ projectRoot: rootDir, toolchainPrefix });

  const cargoArgs = [
    ...toolchainPrefix,
    'build',
    '--lib',
    '--package',
    'graphite-wasm-wrapper',
    '--target',
    WASM_TARGET,
  ];
  if (!debug) {
    cargoArgs.push('--release', '--config', 'profile.release.debug=false');
  }

  console.log(`Building graphite-wasm-wrapper (${profile}${toolchainPrefix.length ? `, ${toolchainPrefix[0]}` : ''})...`);
  execFileSync('cargo', cargoArgs, { cwd: rootDir, stdio: 'inherit' });

  mkdirSync(pkgDir, { recursive: true });
  const wasmArtifact = path.join(
    rootDir,
    'target',
    WASM_TARGET,
    profile,
    'graphite_wasm_wrapper.wasm',
  );
  const bindgenArgs = [
    '--target',
    'web',
    '--out-name',
    'graphite_wasm_wrapper',
    '--out-dir',
    pkgDir,
    ...(debug ? ['--debug'] : ['--no-demangle', '--remove-name-section', '--remove-producers-section']),
    wasmArtifact,
  ];
  console.log('Running wasm-bindgen...');
  execFileSync(wasmBindgenBin, bindgenArgs, { cwd: rootDir, stdio: 'inherit' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const force = process.argv.includes('--force') || process.env.BUILD_WASM === '1';
  const debug = process.argv.includes('--debug');
  ensureWasm({ force, debug });
}
