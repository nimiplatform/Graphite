import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureBranding } from './ensure-branding.mjs';
import { ensureWasm } from './build-wasm.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDir = path.join(rootDir, 'frontend');
const viteBin = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');

async function main() {
  await ensureBranding();
  ensureWasm({ force: process.env.BUILD_WASM === '1' });

  const child = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', '4492', '--strictPort', ...process.argv.slice(2)],
    {
      cwd: frontendDir,
      stdio: 'inherit',
    },
  );

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
