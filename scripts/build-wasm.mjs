import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = path.join(rootDir, 'frontend', 'wrapper', 'pkg');
const wasmOut = path.join(pkgDir, 'graphite_wasm_wrapper_bg.wasm');
const jsOut = path.join(pkgDir, 'graphite_wasm_wrapper.js');

function resolveWasmBindgen() {
  const cargoBin = path.join(
    homedir(),
    '.cargo',
    'bin',
    process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen',
  );
  if (existsSync(cargoBin)) return cargoBin;
  return 'wasm-bindgen';
}

function parseRustMinor(versionOutput) {
  const match = versionOutput.match(/rustc\s+(\d+)\.(\d+)\./);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]) };
}

function resolveRustToolchainPrefix() {
  if (process.env.RUSTUP_TOOLCHAIN) return [];
  try {
    const out = execFileSync('rustc', ['--version'], { encoding: 'utf8' });
    const parsed = parseRustMinor(out);
    if (parsed && (parsed.major > 1 || (parsed.major === 1 && parsed.minor >= 98))) {
      return [];
    }
  } catch {
    // Fall through to rustup toolchain discovery
  }

  try {
    const list = execFileSync('rustup', ['toolchain', 'list'], { encoding: 'utf8' });
    const candidates = list
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/)[0])
      .filter((name) => /^1\.(9[89]|[1-9]\d{2})\./.test(name))
      .sort()
      .reverse();
    for (const candidate of candidates) {
      const targets = execFileSync('rustup', ['target', 'list', '--installed', '--toolchain', candidate], {
        encoding: 'utf8',
      });
      if (targets.includes('wasm32-unknown-unknown')) {
        return [`+${candidate}`];
      }
    }
  } catch {
    // Let cargo run normally and report any missing toolchain clearly
  }

  return [];
}

export function ensureWasm({ force = false, debug = false } = {}) {
  if (!force && existsSync(wasmOut) && existsSync(jsOut)) {
    return;
  }

  const profile = debug ? 'debug' : 'release';
  const toolchainPrefix = resolveRustToolchainPrefix();
  const cargoArgs = [
    ...toolchainPrefix,
    'build',
    '--lib',
    '--package',
    'graphite-wasm-wrapper',
    '--target',
    'wasm32-unknown-unknown',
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
    'wasm32-unknown-unknown',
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
  execFileSync(resolveWasmBindgen(), bindgenArgs, { cwd: rootDir, stdio: 'inherit' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const force = process.argv.includes('--force') || process.env.BUILD_WASM === '1';
  const debug = process.argv.includes('--debug');
  ensureWasm({ force, debug });
}
