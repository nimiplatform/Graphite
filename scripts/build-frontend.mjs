import { execFileSync } from 'node:child_process';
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

  const viteArgs = ['build', ...process.argv.slice(2)];
  execFileSync(process.execPath, [viteBin, ...viteArgs], {
    cwd: frontendDir,
    stdio: 'inherit',
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
