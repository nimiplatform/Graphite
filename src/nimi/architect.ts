import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
} from '@nimiplatform/sdk/app';
import { createId } from '../core/presets';
import type {
  Artboard,
  BlendMode,
  CubicPoint,
  ModifierNode,
  ProceduralLayer,
  ShapeNode,
} from '../core/types';
import {
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  SLOT_VECTOR_ARCHITECT,
  type RequireRuntimeFn,
} from './runtime';

export { SLOT_VECTOR_ARCHITECT };

export const ARCHITECT_MAX_TOKENS = 2800;

export const SAMPLE_ARCHITECT_BRIEF =
  'Design a minimalist Nordic aurora mountain emblem with radial star rays, crisp teal/gold palette, and clean layered geometry';

export interface GeneratedVectorPlan {
  readonly title: string;
  readonly background: string;
  readonly palette: readonly string[];
  readonly layers: readonly ProceduralLayer[];
  readonly notes: readonly string[];
}

export type StreamVectorArchitectOutcome =
  | {
      readonly status: 'completed';
      readonly plan: GeneratedVectorPlan;
      readonly rawText: string;
    }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string };

const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|none|transparent|rgba?\([^)]+\))$/;

function sanitizeColor(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (SAFE_COLOR_RE.test(trimmed)) return trimmed;
  }
  return fallback;
}

function num(value: unknown, fallback: number, min = -4000, max = 4000): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(max, Math.max(min, value));
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.min(max, Math.max(min, parsed));
    }
  }
  return fallback;
}

function sanitizeBlendMode(value: unknown): BlendMode {
  if (
    value === 'normal' ||
    value === 'multiply' ||
    value === 'screen' ||
    value === 'overlay' ||
    value === 'lighten' ||
    value === 'darken'
  ) {
    return value;
  }
  return 'normal';
}

/**
 * Robustly extracts a JSON object from raw model output, supporting ```json fences,
 * multiple fenced blocks, surrounding prose, and stray trailing commas.
 */
export function extractFencedJsonObject(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const candidates: string[] = [];

  const fencedRegex = /```([a-zA-Z0-9_-]*)\s*([\s\S]*?)```/gi;
  const jsonFenced: string[] = [];
  const otherFenced: string[] = [];
  for (const match of trimmed.matchAll(fencedRegex)) {
    const lang = (match[1] ?? '').toLowerCase();
    const content = (match[2] ?? '').trim();
    if (!content) continue;
    if (lang === 'json' || content.startsWith('{')) {
      jsonFenced.push(content);
    } else {
      otherFenced.push(content);
    }
  }
  candidates.push(...jsonFenced, ...otherFenced);
  candidates.push(trimmed);

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    const attempts = [candidate, candidate.replace(/,\s*([}\]])/g, '$1')];
    for (const attempt of attempts) {
      try {
        const parsed = JSON.parse(attempt) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Try next candidate
      }
    }
  }

  return null;
}

function normalizeCubicPoints(raw: unknown): CubicPoint[] {
  if (!Array.isArray(raw)) return [];
  const pts: CubicPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const x = num(o.x, 400);
    const y = num(o.y, 300);
    pts.push({
      x,
      y,
      handleInX: num(o.handleInX ?? o.inX, x),
      handleInY: num(o.handleInY ?? o.inY, y),
      handleOutX: num(o.handleOutX ?? o.outX, x),
      handleOutY: num(o.handleOutY ?? o.outY, y),
    });
  }
  return pts;
}

function normalizeShape(raw: unknown, fallbackIndex: number): ShapeNode | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const rawKind = String(o.kind ?? o.type ?? '').toLowerCase();

  if (rawKind === 'rect' || rawKind === 'rectangle') {
    return {
      kind: 'rect',
      x: num(o.x, 320),
      y: num(o.y, 240),
      width: num(o.width ?? o.w, 160, 4, 1600),
      height: num(o.height ?? o.h, 110, 4, 1600),
      rx: num(o.rx ?? o.radius, 8, 0, 200),
    };
  }
  if (rawKind === 'ellipse' || rawKind === 'circle') {
    const r = num(o.r ?? o.radius, 64, 2, 800);
    return {
      kind: 'ellipse',
      cx: num(o.cx ?? o.x, 400),
      cy: num(o.cy ?? o.y, 300),
      rx: num(o.rx, r, 2, 800),
      ry: num(o.ry, r, 2, 800),
    };
  }
  if (rawKind === 'polygon' || rawKind === 'star' || rawKind === 'triangle' || rawKind === 'hexagon') {
    const defaultSides = rawKind === 'triangle' ? 3 : rawKind === 'hexagon' ? 6 : 6;
    const radius = num(o.radius ?? o.r, 84, 4, 800);
    return {
      kind: 'polygon',
      cx: num(o.cx ?? o.x, 400),
      cy: num(o.cy ?? o.y, 300),
      radius,
      innerRadius: num(o.innerRadius ?? o.inner_radius, Math.round(radius * 0.48), 2, 800),
      sides: Math.round(num(o.sides ?? o.points, defaultSides, 3, 48)),
      isStar: typeof o.isStar === 'boolean' ? o.isStar : rawKind === 'star',
      rotation: num(o.rotation ?? o.angle, 0, -360, 360),
    };
  }
  if (rawKind === 'path' || rawKind === 'bezier' || rawKind === 'curve') {
    const pts = normalizeCubicPoints(o.points);
    if (pts.length >= 2) {
      return {
        kind: 'path',
        points: pts,
        closed: Boolean(o.closed),
      };
    }
    return {
      kind: 'path',
      closed: true,
      points: [
        { x: 260, y: 380, handleInX: 260, handleInY: 380, handleOutX: 310, handleOutY: 300 },
        { x: 400, y: 200, handleInX: 360, handleInY: 230, handleOutX: 440, handleOutY: 230 },
        { x: 540, y: 380, handleInX: 490, handleInY: 300, handleOutX: 540, handleOutY: 380 },
      ],
    };
  }
  if (rawKind === 'text' || rawKind === 'label') {
    const content =
      typeof o.content === 'string' && o.content.trim()
        ? o.content.trim().slice(0, 80)
        : typeof o.text === 'string' && o.text.trim()
          ? o.text.trim().slice(0, 80)
          : `GRAPHITE ${fallbackIndex + 1}`;
    const align =
      o.align === 'start' || o.align === 'middle' || o.align === 'end' ? o.align : 'middle';
    return {
      kind: 'text',
      x: num(o.x, 400),
      y: num(o.y, 490),
      content,
      fontSize: num(o.fontSize ?? o.font_size, 22, 8, 160),
      fontWeight: Math.round(num(o.fontWeight ?? o.font_weight, 700, 300, 900)),
      letterSpacing: num(o.letterSpacing ?? o.letter_spacing, 5, -2, 32),
      fontFamily: 'Inter, system-ui, sans-serif',
      align,
    };
  }
  return null;
}

function normalizeModifier(raw: unknown, defaultColor: string): ModifierNode | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const rawType = String(o.type ?? o.kind ?? '').toLowerCase();
  const enabled = typeof o.enabled === 'boolean' ? o.enabled : true;

  if (rawType === 'transform') {
    return {
      id: createId('mod'),
      type: 'transform',
      enabled,
      tx: num(o.tx ?? o.dx, 0, -1000, 1000),
      ty: num(o.ty ?? o.dy, 0, -1000, 1000),
      rotation: num(o.rotation ?? o.angle, 0, -360, 360),
      scaleX: num(o.scaleX ?? o.scale, 1, 0.1, 6),
      scaleY: num(o.scaleY ?? o.scale, 1, 0.1, 6),
    };
  }
  if (rawType === 'radial_array' || rawType === 'radial' || rawType === 'radial_repeat') {
    return {
      id: createId('mod'),
      type: 'radial_array',
      enabled,
      count: Math.round(num(o.count, 12, 1, 48)),
      radius: num(o.radius, 120, 0, 500),
      centerX: num(o.centerX ?? o.cx, 400),
      centerY: num(o.centerY ?? o.cy, 280),
      startAngle: num(o.startAngle, 0, -360, 360),
      endAngle: num(o.endAngle, 360, -360, 720),
      rotateItems: typeof o.rotateItems === 'boolean' ? o.rotateItems : true,
      scaleDecay: num(o.scaleDecay, 1, 0.7, 1.15),
    };
  }
  if (rawType === 'grid_repeat' || rawType === 'grid') {
    return {
      id: createId('mod'),
      type: 'grid_repeat',
      enabled,
      columns: Math.round(num(o.columns ?? o.cols, 4, 1, 12)),
      rows: Math.round(num(o.rows, 3, 1, 12)),
      spacingX: num(o.spacingX, 60, 4, 400),
      spacingY: num(o.spacingY, 60, 4, 400),
      staggerX: num(o.staggerX, 0, -200, 200),
      scaleStep: num(o.scaleStep, 0, -0.1, 0.2),
    };
  }
  if (rawType === 'mirror' || rawType === 'symmetry') {
    const axis =
      o.axis === 'horizontal' || o.axis === 'vertical' || o.axis === 'both'
        ? o.axis
        : 'horizontal';
    return {
      id: createId('mod'),
      type: 'mirror',
      enabled,
      axis,
      centerX: num(o.centerX ?? o.cx, 400),
      centerY: num(o.centerY ?? o.cy, 300),
      keepOriginal: typeof o.keepOriginal === 'boolean' ? o.keepOriginal : true,
    };
  }
  if (rawType === 'style' || rawType === 'fill_stroke') {
    const lineCap =
      o.lineCap === 'butt' || o.lineCap === 'round' || o.lineCap === 'square'
        ? o.lineCap
        : 'round';
    return {
      id: createId('mod'),
      type: 'style',
      enabled,
      fill: sanitizeColor(o.fill, defaultColor),
      fillOpacity: num(o.fillOpacity ?? o.fill_opacity, 0.88, 0, 1),
      stroke: sanitizeColor(o.stroke, '#e8f6ff'),
      strokeWidth: num(o.strokeWidth ?? o.stroke_width, 1.5, 0, 24),
      strokeOpacity: num(o.strokeOpacity ?? o.stroke_opacity, 0.9, 0, 1),
      strokeDasharray: typeof o.strokeDasharray === 'string' ? o.strokeDasharray.slice(0, 32) : '',
      lineCap,
    };
  }
  if (rawType === 'shadow_blur' || rawType === 'shadow' || rawType === 'glow') {
    return {
      id: createId('mod'),
      type: 'shadow_blur',
      enabled,
      blur: num(o.blur, 0, 0, 24),
      shadowX: num(o.shadowX, 0, -40, 40),
      shadowY: num(o.shadowY, 4, -40, 40),
      shadowBlur: num(o.shadowBlur, 10, 0, 32),
      shadowColor: sanitizeColor(o.shadowColor, defaultColor),
      shadowOpacity: num(o.shadowOpacity, 0.45, 0, 1),
    };
  }
  if (rawType === 'perturb' || rawType === 'wave' || rawType === 'jitter') {
    const mode = o.mode === 'jitter' || rawType === 'jitter' ? 'jitter' : 'wave';
    return {
      id: createId('mod'),
      type: 'perturb',
      enabled,
      mode,
      amplitude: num(o.amplitude, 6, 0, 48),
      frequency: num(o.frequency, 5, 0.5, 24),
      seed: Math.round(num(o.seed, 7, 1, 9999)),
    };
  }
  return null;
}

function ensureStyleModifier(
  modifiers: ModifierNode[],
  rawObj: Record<string, unknown>,
  fallbackColor: string,
  shapeKind: ShapeNode['kind'],
): ModifierNode[] {
  if (modifiers.some((m) => m.type === 'style')) return modifiers;
  const fill = sanitizeColor(
    rawObj.fill,
    shapeKind === 'path' ? 'none' : fallbackColor,
  );
  const stroke = sanitizeColor(
    rawObj.stroke,
    shapeKind === 'text' ? 'none' : '#e6f5ff',
  );
  return [
    ...modifiers,
    {
      id: createId('mod'),
      type: 'style',
      enabled: true,
      fill,
      fillOpacity: num(rawObj.fillOpacity, shapeKind === 'text' ? 1 : 0.86, 0, 1),
      stroke,
      strokeWidth: num(rawObj.strokeWidth, shapeKind === 'text' ? 0 : shapeKind === 'path' ? 3 : 1.5, 0, 24),
      strokeOpacity: num(rawObj.strokeOpacity, 0.9, 0, 1),
      strokeDasharray: typeof rawObj.strokeDasharray === 'string' ? rawObj.strokeDasharray : '',
      lineCap: 'round',
    },
  ];
}

/**
 * Parses LLM JSON output describing procedural vector layers into a validated GeneratedVectorPlan.
 * Supports both `{ title, palette[], layers[] }` and flat `{ title, palette[], shapes[], modifiers[] }` responses.
 */
export function parseVectorArchitectResponse(
  rawText: string,
  originalPrompt = '',
): GeneratedVectorPlan {
  const obj = extractFencedJsonObject(rawText);
  if (!obj) {
    throw new Error('Model response did not contain a valid Graphite vector JSON object.');
  }

  const title =
    (typeof obj.title === 'string' && obj.title.trim()) ||
    originalPrompt.trim().slice(0, 64) ||
    'Procedural Vector Composition';
  const background = sanitizeColor(obj.background, '#121822');

  const rawPalette = Array.isArray(obj.palette) ? obj.palette : [];
  const palette = rawPalette
    .map((c) => sanitizeColor(c, ''))
    .filter((c) => Boolean(c) && c !== 'none' && c !== 'transparent')
    .slice(0, 8);
  const effectivePalette =
    palette.length > 0 ? palette : ['#2dd4bf', '#65bbe5', '#e4bb72', '#f0f9ff'];

  const notes = Array.isArray(obj.notes)
    ? obj.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 6)
    : [];

  const layers: ProceduralLayer[] = [];

  // Format A: Explicit `layers: [{ name, shape, modifiers[] }]`
  if (Array.isArray(obj.layers)) {
    obj.layers.forEach((rawLayer, index) => {
      if (!rawLayer || typeof rawLayer !== 'object') return;
      const lo = rawLayer as Record<string, unknown>;
      const shape = normalizeShape(lo.shape ?? lo, index);
      if (!shape) return;
      const defaultColor = effectivePalette[index % effectivePalette.length]!;
      const rawMods = Array.isArray(lo.modifiers) ? lo.modifiers : [];
      const mods = rawMods
        .map((m) => normalizeModifier(m, defaultColor))
        .filter((m): m is ModifierNode => m !== null);
      const finalMods = ensureStyleModifier(mods, lo, defaultColor, shape.kind);
      const name =
        (typeof lo.name === 'string' && lo.name.trim()) ||
        `AI Layer ${index + 1}`;
      layers.push({
        id: createId('ai_layer'),
        name,
        visible: true,
        locked: false,
        opacity: num(lo.opacity, 1, 0.05, 1),
        blendMode: sanitizeBlendMode(lo.blendMode),
        shape,
        modifiers: finalMods,
      });
    });
  }

  // Format B: Flat `shapes[]` + optional `modifiers[]` (matching prompt shorthand)
  if (layers.length === 0 && Array.isArray(obj.shapes)) {
    const sharedModifiers = Array.isArray(obj.modifiers) ? obj.modifiers : [];
    obj.shapes.forEach((rawShape, index) => {
      if (!rawShape || typeof rawShape !== 'object') return;
      const so = rawShape as Record<string, unknown>;
      const shape = normalizeShape(so, index);
      if (!shape) return;
      const defaultColor = effectivePalette[index % effectivePalette.length]!;
      const localModsRaw = Array.isArray(so.modifiers) ? so.modifiers : [];
      const targetedShared = sharedModifiers.filter((m) => {
        if (!m || typeof m !== 'object') return false;
        const mo = m as Record<string, unknown>;
        if (typeof mo.shapeIndex === 'number') return mo.shapeIndex === index;
        if (typeof mo.targetIndex === 'number') return mo.targetIndex === index;
        return index === 0 && mo.shapeIndex === undefined && mo.targetIndex === undefined;
      });
      const mods = [...localModsRaw, ...targetedShared]
        .map((m) => normalizeModifier(m, defaultColor))
        .filter((m): m is ModifierNode => m !== null);
      const finalMods = ensureStyleModifier(mods, so, defaultColor, shape.kind);
      const name =
        (typeof so.name === 'string' && so.name.trim()) ||
        `AI Shape ${index + 1}`;
      layers.push({
        id: createId('ai_layer'),
        name,
        visible: true,
        locked: false,
        opacity: num(so.opacity, 1, 0.05, 1),
        blendMode: sanitizeBlendMode(so.blendMode),
        shape,
        modifiers: finalMods,
      });
    });
  }

  if (layers.length === 0) {
    throw new Error('Model JSON did not include any valid procedural vector shapes or layers.');
  }

  return {
    title,
    background,
    palette: effectivePalette,
    layers,
    notes,
  };
}

export function buildVectorArchitectMessages(options: {
  readonly brief: string;
  readonly artboard: Pick<Artboard, 'width' | 'height' | 'name' | 'background'>;
}): readonly NimiLocalAppTextMessage[] {
  return [
    {
      role: 'system',
      text: [
        'You are the AI Vector & Node-Graph Architect inside Graphite (a procedural vector graphics studio).',
        `Target artboard size: ${options.artboard.width}x${options.artboard.height} (center at ${Math.round(options.artboard.width / 2)}, ${Math.round(options.artboard.height / 2)}).`,
        'Return ONLY a fenced ```json``` block with NO extra prose outside the fence, following this exact schema:',
        '```json',
        '{',
        '  "title": "Nordic Aurora Mountain Emblem",',
        '  "background": "#101822",',
        '  "palette": ["#2dd4bf", "#65bbe5", "#e4bb72", "#e6f6ff"],',
        '  "notes": ["Uses 12-ray radial array for aurora stars", "Layered mirrored mountain ridges"],',
        '  "shapes": [',
        '    {',
        '      "name": "Aurora Star Rays",',
        '      "kind": "polygon",',
        '      "cx": 400, "cy": 250, "radius": 26, "innerRadius": 10, "sides": 3, "isStar": false, "rotation": 0,',
        '      "modifiers": [',
        '        { "type": "radial_array", "count": 12, "radius": 135, "centerX": 400, "centerY": 250, "startAngle": -75, "endAngle": 75, "rotateItems": true, "scaleDecay": 1 },',
        '        { "type": "style", "fill": "#e4bb72", "fillOpacity": 0.9, "stroke": "none", "strokeWidth": 0 }',
        '      ]',
        '    }',
        '  ]',
        '}',
        '```',
        'Supported shape `kind` values: "rect" (x,y,width,height,rx), "ellipse" (cx,cy,rx,ry), "polygon" (cx,cy,radius,innerRadius,sides,isStar,rotation), "path" (closed, points:[{x,y,handleInX,handleInY,handleOutX,handleOutY}]), "text" (x,y,content,fontSize,fontWeight,letterSpacing,align).',
        'Supported modifier `type` values: "transform", "radial_array", "grid_repeat", "mirror" (axis:"horizontal"|"vertical"|"both"), "style" (fill,fillOpacity,stroke,strokeWidth,strokeDasharray), "shadow_blur", "perturb" (mode:"wave"|"jitter",amplitude,frequency,seed).',
        'Design 4 to 7 crisp, cohesive, centered procedural layers with strong composition and contrast.',
      ].join('\n'),
    },
    {
      role: 'user',
      text: `Visual design brief:\n${options.brief.trim() || SAMPLE_ARCHITECT_BRIEF}`,
    },
  ];
}

export async function streamVectorArchitectPlan(options: {
  readonly brief: string;
  readonly artboard: Pick<Artboard, 'width' | 'height' | 'name' | 'background'>;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<StreamVectorArchitectOutcome> {
  if (!options.brief.trim()) {
    return {
      status: 'failed',
      message: 'Enter a visual design brief or click Sample Brief before generating.',
    };
  }

  const guardFn = options.requireRuntimeFn ?? guardNimiRuntime;
  const runtime = await guardFn({
    feature: 'AI Vector Architect',
    slotId: SLOT_VECTOR_ARCHITECT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) {
    return { status: 'cancelled' };
  }

  const messages = buildVectorArchitectMessages({
    brief: options.brief,
    artboard: options.artboard,
  });

  let fullText = '';
  let aborted = false;

  const stream = await scope.client.ai.text.streamTurn({
    selection: { slotId: SLOT_VECTOR_ARCHITECT },
    messages,
    maxTokens: ARCHITECT_MAX_TOKENS,
  });

  const cancelStream = () => {
    aborted = true;
    void Promise.resolve(stream.cancel()).catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || options.signal?.aborted || scope.signal.aborted) {
        return { status: 'cancelled' };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Vector Architect generation failed'}${hint}`,
        };
      } else if (event.type === 'completed') {
        break;
      }
    }
    if (aborted) return { status: 'cancelled' };
    const plan = parseVectorArchitectResponse(fullText, options.brief);
    return { status: 'completed', plan, rawText: fullText };
  } catch (error) {
    if (aborted || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'cancelled' };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}
