import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const infoPath = path.join(rootDir, '.branding');
const brandingDir = path.join(rootDir, 'branding');
const markerPath = path.join(brandingDir, '.branding');

export async function ensureBranding() {
  const info = readFileSync(infoPath, 'utf8');
  if (existsSync(markerPath) && readFileSync(markerPath, 'utf8') === info) {
    return;
  }

  const lines = info
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const [url, expectedHash] = lines;
  if (!url || !expectedHash) {
    throw new Error(`Invalid .branding file at ${infoPath}`);
  }

  console.log(`Downloading Graphite branding assets from ${url}...`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download Graphite branding assets (${response.status}): ${url}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const actualHash = createHash('sha256').update(buffer).digest('hex').toLowerCase();
  if (actualHash !== expectedHash.toLowerCase()) {
    throw new Error(`Branding SHA-256 mismatch: expected ${expectedHash}, got ${actualHash}`);
  }

  const archivePath = path.join(tmpdir(), `graphite-branding-${process.pid}.tar.gz`);
  writeFileSync(archivePath, buffer);
  try {
    rmSync(brandingDir, { recursive: true, force: true });
    mkdirSync(brandingDir, { recursive: true });
    execFileSync('tar', ['-xzf', archivePath, '-C', brandingDir, '--strip-components=1'], {
      stdio: 'inherit',
    });
    writeFileSync(markerPath, info);
  } finally {
    rmSync(archivePath, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureBranding().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
