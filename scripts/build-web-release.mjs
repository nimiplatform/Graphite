import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { packHostedWeb } from '@nimiplatform/app-tools/web/release';

import { ensureWasm } from './build-wasm.mjs';
import { ensureBranding } from './ensure-branding.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDir = path.join(repoRoot, 'frontend');
const outDir = path.join(repoRoot, 'dist-web');

const archiveEnv = process.env.NIMI_WEB_ARCHIVE?.trim() || '';
const archivePath = archiveEnv ? path.resolve(repoRoot, archiveEnv) : '';

const requireFromFrontend = createRequire(path.join(frontendDir, 'package.json'));

function resolveViteBin() {
  const pkgJsonPath = requireFromFrontend.resolve('vite/package.json');
  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
  const rel = typeof pkgJson.bin === 'string' ? pkgJson.bin : pkgJson.bin?.vite;
  if (!rel) {
    throw new Error('Unable to resolve "vite" CLI entry from frontend/node_modules/vite/package.json.');
  }
  return path.resolve(path.dirname(pkgJsonPath), rel);
}

async function main() {
  await ensureBranding();
  ensureWasm({ force: process.env.BUILD_WASM === '1' });

  const viteEntry = resolveViteBin();

  // Defer archive packing until after Vite's staticAssets writeBundle hook and SPA hygiene checks.
  const buildEnv = {
    ...process.env,
    NODE_ENV: 'production',
    NIMI_APP_CARRIER: 'web',
  };
  delete buildEnv.NIMI_WEB_ARCHIVE;

  const buildResult = spawnSync(process.execPath, [viteEntry, 'build', '--mode', 'web-release'], {
    cwd: frontendDir,
    env: buildEnv,
    stdio: 'inherit',
  });

  if (buildResult.error) {
    throw buildResult.error;
  }
  if (buildResult.status !== 0) {
    process.exit(buildResult.status ?? 1);
  }

  // Defense-in-depth cleanup for files incompatible with Hosted Web SPA hosting.
  for (const excludedPath of ['404.html', 'service-worker.js', 'sw.js', '__nimi']) {
    const fullPath = path.join(outDir, excludedPath);
    if (existsSync(fullPath)) {
      rmSync(fullPath, { recursive: true, force: true });
    }
  }

  const indexHtmlPath = path.join(outDir, 'index.html');
  const manifestPath = path.join(outDir, 'nimi-web-bundle.json');
  if (!existsSync(indexHtmlPath)) {
    throw new Error(`Hosted Web release build missing index.html in ${outDir}`);
  }
  if (!existsSync(manifestPath)) {
    throw new Error(`Hosted Web release build missing nimi-web-bundle.json in ${outDir}`);
  }

  const bundleManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const bundleVersion = bundleManifest.version;
  if (typeof bundleVersion !== 'string' || !bundleVersion.trim()) {
    throw new Error('nimi-web-bundle.json is missing a valid version.');
  }
  if (bundleManifest.app_id !== 'io.github.nimiplatform.graphite') {
    throw new Error(`Unexpected app_id in nimi-web-bundle.json: ${String(bundleManifest.app_id)}`);
  }

  const releaseDir = path.join(outDir, '_releases', bundleVersion);
  const assetsDir = path.join(releaseDir, 'assets');
  const appIconPath = path.join(releaseDir, 'app-icon.png');
  const demoArtworkDir = path.join(outDir, 'demo-artwork');

  for (const [label, targetPath] of [
    [`_releases/${bundleVersion}/assets`, assetsDir],
    [`_releases/${bundleVersion}/app-icon.png`, appIconPath],
    ['demo-artwork', demoArtworkDir],
  ]) {
    if (!existsSync(targetPath)) {
      throw new Error(`Hosted Web release build missing required runtime asset "${label}" in ${outDir}`);
    }
  }

  const assetFiles = readdirSync(assetsDir);
  const wasmFile = assetFiles.find((name) => /^graphite_wasm_wrapper_bg.*\.wasm$/i.test(name));
  const jsFile = assetFiles.find((name) => /\.js$/i.test(name));
  const cssFile = assetFiles.find((name) => /\.css$/i.test(name));

  if (!wasmFile || statSync(path.join(assetsDir, wasmFile)).size === 0) {
    throw new Error(`Hosted Web release build missing non-empty Graphite WASM binary in ${assetsDir}`);
  }
  if (!jsFile || statSync(path.join(assetsDir, jsFile)).size === 0) {
    throw new Error(`Hosted Web release build missing minified JS bundle (WASM bindings) in ${assetsDir}`);
  }
  if (!cssFile || statSync(path.join(assetsDir, cssFile)).size === 0) {
    throw new Error(`Hosted Web release build missing CSS bundle in ${assetsDir}`);
  }

  const demoFiles = readdirSync(demoArtworkDir).filter((name) => name.endsWith('.graphite'));
  if (demoFiles.length === 0) {
    throw new Error(`Hosted Web release build missing .graphite demo artwork files in ${demoArtworkDir}`);
  }

  if (archivePath) {
    mkdirSync(path.dirname(archivePath), { recursive: true });
    await packHostedWeb(outDir, archivePath, { root: repoRoot });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
