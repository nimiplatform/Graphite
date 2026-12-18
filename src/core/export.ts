import { serializeArtboardToSvg } from './graph';
import type { Artboard, GraphiteWorkspace, ModifierNode, ProceduralLayer, ShapeNode } from './types';

export interface GraphiteProjectDocument {
  readonly format: 'graphite-project-v1';
  readonly exportedAt: string;
  readonly workspace: GraphiteWorkspace;
}

export function serializeProjectJson(
  workspace: GraphiteWorkspace,
  nowIso: string = new Date().toISOString(),
): string {
  const payload: GraphiteProjectDocument = {
    format: 'graphite-project-v1',
    exportedAt: nowIso,
    workspace,
  };
  return JSON.stringify(payload, null, 2);
}

function isValidShape(raw: unknown): raw is ShapeNode {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  switch (obj.kind) {
    case 'rect':
      return (
        typeof obj.x === 'number' &&
        typeof obj.y === 'number' &&
        typeof obj.width === 'number' &&
        typeof obj.height === 'number' &&
        typeof obj.rx === 'number'
      );
    case 'ellipse':
      return (
        typeof obj.cx === 'number' &&
        typeof obj.cy === 'number' &&
        typeof obj.rx === 'number' &&
        typeof obj.ry === 'number'
      );
    case 'polygon':
      return (
        typeof obj.cx === 'number' &&
        typeof obj.cy === 'number' &&
        typeof obj.radius === 'number' &&
        typeof obj.innerRadius === 'number' &&
        typeof obj.sides === 'number' &&
        typeof obj.isStar === 'boolean' &&
        typeof obj.rotation === 'number'
      );
    case 'path':
      return Array.isArray(obj.points) && typeof obj.closed === 'boolean';
    case 'text':
      return (
        typeof obj.x === 'number' &&
        typeof obj.y === 'number' &&
        typeof obj.content === 'string' &&
        typeof obj.fontSize === 'number'
      );
    default:
      return false;
  }
}

function isValidModifier(raw: unknown): raw is ModifierNode {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.enabled !== 'boolean') return false;
  return (
    obj.type === 'transform' ||
    obj.type === 'radial_array' ||
    obj.type === 'grid_repeat' ||
    obj.type === 'mirror' ||
    obj.type === 'style' ||
    obj.type === 'shadow_blur' ||
    obj.type === 'perturb'
  );
}

function isValidLayer(raw: unknown): raw is ProceduralLayer {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    typeof obj.visible === 'boolean' &&
    typeof obj.locked === 'boolean' &&
    typeof obj.opacity === 'number' &&
    isValidShape(obj.shape) &&
    Array.isArray(obj.modifiers) &&
    obj.modifiers.every(isValidModifier)
  );
}

function isValidArtboard(raw: unknown): raw is Artboard {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    typeof obj.width === 'number' &&
    obj.width > 0 &&
    typeof obj.height === 'number' &&
    obj.height > 0 &&
    typeof obj.background === 'string' &&
    Array.isArray(obj.layers) &&
    obj.layers.every(isValidLayer)
  );
}

export function parseProjectJson(rawJson: string): GraphiteWorkspace {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    throw new Error('Invalid JSON file: could not parse Graphite project.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid Graphite project structure.');
  }
  const obj = parsed as Record<string, unknown>;
  const candidate =
    obj.format === 'graphite-project-v1' && obj.workspace && typeof obj.workspace === 'object'
      ? (obj.workspace as Record<string, unknown>)
      : obj;

  if (!Array.isArray(candidate.artboards) || candidate.artboards.length === 0) {
    throw new Error('Graphite project must contain at least one valid artboard.');
  }

  const artboards = candidate.artboards.filter(isValidArtboard);
  if (artboards.length === 0) {
    throw new Error('No valid artboards found in Graphite JSON file.');
  }

  const requestedActive =
    typeof candidate.activeArtboardId === 'string' ? candidate.activeArtboardId : '';
  const activeArtboardId = artboards.some((a) => a.id === requestedActive)
    ? requestedActive
    : artboards[0]!.id;

  return {
    schemaVersion: 1,
    activeArtboardId,
    artboards,
  };
}

export function slugifyFilename(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'graphite-artwork';
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadArtboardSvg(artboard: Artboard): string {
  const svg = serializeArtboardToSvg(artboard);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerFileDownload(blob, `${slugifyFilename(artboard.name)}.svg`);
  return svg;
}

export async function exportArtboardPng(artboard: Artboard, scale = 2): Promise<void> {
  const svg = serializeArtboardToSvg(artboard);
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to rasterize SVG onto canvas.'));
      el.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(artboard.width * scale);
    canvas.height = Math.round(artboard.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable for PNG export.');
    }
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, artboard.width, artboard.height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG image.'));
      }, 'image/png');
    });
    triggerFileDownload(pngBlob, `${slugifyFilename(artboard.name)}.png`);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
