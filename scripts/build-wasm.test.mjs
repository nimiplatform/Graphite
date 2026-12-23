import { describe, expect, it } from 'vitest';
import {
  ensureWasmBindgen,
  ensureWasmTarget,
  parseWasmBindgenVersion,
  readCargoLockPackageVersion,
  resolveRustToolchainPrefix,
} from './build-wasm.mjs';

const SAMPLE_LOCK = `
[[package]]
name = "serde"
version = "1.0.219"

[[package]]
name = "wasm-bindgen"
version = "0.2.129"
source = "registry+https://github.com/crates.io-index"
`;

describe('build-wasm prerequisites', () => {
  it('parses the pinned wasm-bindgen version from Cargo.lock', () => {
    expect(readCargoLockPackageVersion(SAMPLE_LOCK, 'wasm-bindgen')).toBe('0.2.129');
    expect(() => readCargoLockPackageVersion(SAMPLE_LOCK, 'missing-crate')).toThrow(/missing-crate/);
    expect(parseWasmBindgenVersion('wasm-bindgen 0.2.129\n')).toBe('0.2.129');
    expect(parseWasmBindgenVersion('invalid')).toBeNull();
  });

  it('skips rustup target add when wasm32-unknown-unknown is already installed', () => {
    const calls = [];
    const result = ensureWasmTarget({
      exec(cmd, args) {
        calls.push([cmd, args]);
        return 'x86_64-unknown-linux-gnu\nwasm32-unknown-unknown\n';
      },
    });
    expect(result).toEqual({ installed: false, target: 'wasm32-unknown-unknown' });
    expect(calls).toEqual([['rustup', ['target', 'list', '--installed']]]);
  });

  it('installs wasm32-unknown-unknown when missing from rustup targets', () => {
    const calls = [];
    const result = ensureWasmTarget({
      toolchainPrefix: ['+1.99.0-x86_64-unknown-linux-gnu'],
      exec(cmd, args) {
        calls.push([cmd, args]);
        if (args.includes('list')) return 'x86_64-unknown-linux-gnu\n';
        return '';
      },
    });
    expect(result).toEqual({ installed: true, target: 'wasm32-unknown-unknown' });
    expect(calls).toEqual([
      ['rustup', ['target', 'list', '--installed', '--toolchain', '1.99.0-x86_64-unknown-linux-gnu']],
      ['rustup', ['target', 'add', 'wasm32-unknown-unknown', '--toolchain', '1.99.0-x86_64-unknown-linux-gnu']],
    ]);
  });

  it('reuses wasm-bindgen when installed version matches Cargo.lock', () => {
    const calls = [];
    const bin = ensureWasmBindgen({
      projectRoot: '/repo',
      readFile: () => SAMPLE_LOCK,
      resolveBin: () => '/home/user/.cargo/bin/wasm-bindgen',
      exec(cmd, args) {
        calls.push([cmd, args]);
        return 'wasm-bindgen 0.2.129\n';
      },
    });
    expect(bin).toBe('/home/user/.cargo/bin/wasm-bindgen');
    expect(calls).toEqual([['/home/user/.cargo/bin/wasm-bindgen', ['--version']]]);
  });

  it('installs matching wasm-bindgen-cli when missing or mismatched', () => {
    const calls = [];
    let installed = false;
    const bin = ensureWasmBindgen({
      projectRoot: '/repo',
      readFile: () => SAMPLE_LOCK,
      resolveBin: () => (installed ? '/home/user/.cargo/bin/wasm-bindgen' : 'wasm-bindgen'),
      exec(cmd, args) {
        calls.push([cmd, args]);
        if (cmd === 'cargo') {
          installed = true;
          return '';
        }
        if (!installed) {
          throw new Error('ENOENT');
        }
        return 'wasm-bindgen 0.2.129\n';
      },
    });
    expect(bin).toBe('/home/user/.cargo/bin/wasm-bindgen');
    expect(calls).toEqual([
      ['wasm-bindgen', ['--version']],
      ['cargo', ['install', '--locked', '--force', 'wasm-bindgen-cli', '--version', '0.2.129']],
      ['/home/user/.cargo/bin/wasm-bindgen', ['--version']],
    ]);
  });

  it('prefers the newest >=1.98 toolchain numerically when default rustc is older', () => {
    const prefix = resolveRustToolchainPrefix({
      env: {},
      exec(cmd, args) {
        if (cmd === 'rustc') return 'rustc 1.95.0\n';
        if (cmd === 'rustup' && args[0] === 'toolchain') {
          return '1.98.1-x86_64-unknown-linux-gnu\n1.100.1-x86_64-unknown-linux-gnu\n1.99.0-x86_64-unknown-linux-gnu\n';
        }
        return 'x86_64-unknown-linux-gnu\n';
      },
    });
    expect(prefix).toEqual(['+1.100.1-x86_64-unknown-linux-gnu']);
  });
});
