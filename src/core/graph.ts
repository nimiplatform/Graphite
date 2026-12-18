import type {
  Artboard,
  BoundingBox,
  CubicPoint,
  EvaluatedArtboard,
  EvaluatedFilterDef,
  EvaluatedInstance,
  EvaluatedLayer,
  EvaluatedPrimitive,
  EvaluatedStyle,
  GridRepeatModifier,
  MirrorModifier,
  ModifierNode,
  PerturbModifier,
  Point2D,
  ProceduralLayer,
  RadialArrayModifier,
  ShadowBlurModifier,
  ShapeNode,
  StyleModifier,
  TransformModifier,
} from './types';

export type AffineMatrix = readonly [number, number, number, number, number, number];

export const IDENTITY_MATRIX: AffineMatrix = [1, 0, 0, 1, 0, 0];

export const DEFAULT_STYLE: EvaluatedStyle = {
  fill: '#65bbe5',
  fillOpacity: 0.9,
  stroke: '#e2f4ff',
  strokeWidth: 1.5,
  strokeOpacity: 1,
  strokeDasharray: '',
  lineCap: 'round',
};

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Multiplies two 2D affine matrices [a, b, c, d, e, f] (SVG column-vector convention):
 * x' = a*x + c*y + e
 * y' = b*x + d*y + f
 */
export function multiplyMatrices(m1: AffineMatrix, m2: AffineMatrix): AffineMatrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function translateMatrix(tx: number, ty: number): AffineMatrix {
  return [1, 0, 0, 1, tx, ty];
}

export function scaleMatrix(sx: number, sy: number): AffineMatrix {
  return [sx, 0, 0, sy, 0, 0];
}

export function rotateMatrix(deg: number): AffineMatrix {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cos, sin, -sin, cos, 0, 0];
}

export function rotateAroundMatrix(deg: number, cx: number, cy: number): AffineMatrix {
  return multiplyMatrices(
    multiplyMatrices(translateMatrix(cx, cy), rotateMatrix(deg)),
    translateMatrix(-cx, -cy),
  );
}

export function scaleAroundMatrix(
  sx: number,
  sy: number,
  cx: number,
  cy: number,
): AffineMatrix {
  return multiplyMatrices(
    multiplyMatrices(translateMatrix(cx, cy), scaleMatrix(sx, sy)),
    translateMatrix(-cx, -cy),
  );
}

export function applyMatrixToPoint(m: AffineMatrix, p: Point2D): Point2D {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  };
}

export function matrixToSvgTransform(m: AffineMatrix): string {
  if (
    Math.abs(m[0] - 1) < 1e-6 &&
    Math.abs(m[1]) < 1e-6 &&
    Math.abs(m[2]) < 1e-6 &&
    Math.abs(m[3] - 1) < 1e-6 &&
    Math.abs(m[4]) < 1e-6 &&
    Math.abs(m[5]) < 1e-6
  ) {
    return '';
  }
  return `matrix(${fmt(m[0])} ${fmt(m[1])} ${fmt(m[2])} ${fmt(m[3])} ${fmt(m[4])} ${fmt(m[5])})`;
}

function mulberry32(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointsToPathD(points: readonly Point2D[], closed: boolean): string {
  if (points.length === 0) return '';
  const parts = [`M ${fmt(points[0]!.x)} ${fmt(points[0]!.y)}`];
  for (let i = 1; i < points.length; i += 1) {
    parts.push(`L ${fmt(points[i]!.x)} ${fmt(points[i]!.y)}`);
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

function cubicPointsToPathD(points: readonly CubicPoint[], closed: boolean): string {
  if (points.length === 0) return '';
  const parts = [`M ${fmt(points[0]!.x)} ${fmt(points[0]!.y)}`];
  const segmentCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segmentCount; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    parts.push(
      `C ${fmt(a.handleOutX)} ${fmt(a.handleOutY)}, ${fmt(b.handleInX)} ${fmt(b.handleInY)}, ${fmt(b.x)} ${fmt(b.y)}`,
    );
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

function sampleCubicPoints(points: readonly CubicPoint[], closed: boolean, steps = 12): Point2D[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ x: points[0]!.x, y: points[0]!.y }];
  const sampled: Point2D[] = [];
  const segmentCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segmentCount; i += 1) {
    const p0 = points[i]!;
    const p3 = points[(i + 1) % points.length]!;
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0.x +
        3 * mt * mt * t * p0.handleOutX +
        3 * mt * t * t * p3.handleInX +
        t * t * t * p3.x;
      const y =
        mt * mt * mt * p0.y +
        3 * mt * mt * t * p0.handleOutY +
        3 * mt * t * t * p3.handleInY +
        t * t * t * p3.y;
      sampled.push({ x, y });
    }
  }
  if (!closed) {
    const last = points[points.length - 1]!;
    sampled.push({ x: last.x, y: last.y });
  }
  return sampled;
}

function sampleRectVertices(
  x: number,
  y: number,
  width: number,
  height: number,
  rx: number,
): Point2D[] {
  const r = Math.max(0, Math.min(rx, Math.abs(width) / 2, Math.abs(height) / 2));
  if (r <= 0.1) {
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  }
  const corners = [
    { cx: x + width - r, cy: y + r, start: -Math.PI / 2, end: 0 },
    { cx: x + width - r, cy: y + height - r, start: 0, end: Math.PI / 2 },
    { cx: x + r, cy: y + height - r, start: Math.PI / 2, end: Math.PI },
    { cx: x + r, cy: y + r, start: Math.PI, end: (3 * Math.PI) / 2 },
  ];
  const pts: Point2D[] = [];
  const arcSteps = 6;
  for (const corner of corners) {
    for (let i = 0; i <= arcSteps; i += 1) {
      const theta = corner.start + ((corner.end - corner.start) * i) / arcSteps;
      pts.push({
        x: corner.cx + Math.cos(theta) * r,
        y: corner.cy + Math.sin(theta) * r,
      });
    }
  }
  return pts;
}

function rectToSvgPathD(
  x: number,
  y: number,
  width: number,
  height: number,
  rx: number,
): string {
  const r = Math.max(0, Math.min(rx, Math.abs(width) / 2, Math.abs(height) / 2));
  if (r <= 0.01) {
    return `M ${fmt(x)} ${fmt(y)} H ${fmt(x + width)} V ${fmt(y + height)} H ${fmt(x)} Z`;
  }
  return [
    `M ${fmt(x + r)} ${fmt(y)}`,
    `H ${fmt(x + width - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + width)} ${fmt(y + r)}`,
    `V ${fmt(y + height - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + width - r)} ${fmt(y + height)}`,
    `H ${fmt(x + r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x)} ${fmt(y + height - r)}`,
    `V ${fmt(y + r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)}`,
    'Z',
  ].join(' ');
}

function ellipseToSvgPathD(cx: number, cy: number, rx: number, ry: number): string {
  const safeRx = Math.max(0.5, Math.abs(rx));
  const safeRy = Math.max(0.5, Math.abs(ry));
  return [
    `M ${fmt(cx - safeRx)} ${fmt(cy)}`,
    `A ${fmt(safeRx)} ${fmt(safeRy)} 0 1 0 ${fmt(cx + safeRx)} ${fmt(cy)}`,
    `A ${fmt(safeRx)} ${fmt(safeRy)} 0 1 0 ${fmt(cx - safeRx)} ${fmt(cy)}`,
    'Z',
  ].join(' ');
}

function sampleEllipseVertices(cx: number, cy: number, rx: number, ry: number, segs = 48): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segs; i += 1) {
    const theta = (i / segs) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(theta) * rx,
      y: cy + Math.sin(theta) * ry,
    });
  }
  return pts;
}

function buildPolygonVertices(
  cx: number,
  cy: number,
  radius: number,
  innerRadius: number,
  sides: number,
  isStar: boolean,
  rotationDeg: number,
): Point2D[] {
  const safeSides = Math.max(3, Math.min(64, Math.round(sides)));
  const totalPts = isStar ? safeSides * 2 : safeSides;
  const baseRad = ((rotationDeg - 90) * Math.PI) / 180;
  const pts: Point2D[] = [];
  for (let i = 0; i < totalPts; i += 1) {
    const angle = baseRad + (i * Math.PI * 2) / totalPts;
    const r = isStar && i % 2 === 1 ? innerRadius : radius;
    pts.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }
  return pts;
}

export function computeBoundsForPoints(points: readonly Point2D[]): BoundingBox {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function mergeBounds(boxes: readonly (BoundingBox | null)[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const b of boxes) {
    if (!b) continue;
    found = true;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!found) return null;
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

function estimateTextCorners(primitive: Extract<EvaluatedPrimitive, { kind: 'text' }>): Point2D[] {
  const approxWidth = Math.max(
    primitive.fontSize * 0.6,
    primitive.content.length * (primitive.fontSize * 0.58 + primitive.letterSpacing),
  );
  const left =
    primitive.align === 'middle'
      ? primitive.x - approxWidth / 2
      : primitive.align === 'end'
        ? primitive.x - approxWidth
        : primitive.x;
  const top = primitive.y - primitive.fontSize * 0.85;
  const height = primitive.fontSize * 1.15;
  return [
    { x: left, y: top },
    { x: left + approxWidth, y: top },
    { x: left + approxWidth, y: top + height },
    { x: left, y: top + height },
  ];
}

function computeInstanceBounds(primitive: EvaluatedPrimitive, matrix: AffineMatrix): BoundingBox {
  const pts =
    primitive.kind === 'path'
      ? primitive.vertices.map((p) => applyMatrixToPoint(matrix, p))
      : estimateTextCorners(primitive).map((p) => applyMatrixToPoint(matrix, p));
  return computeBoundsForPoints(pts);
}

/**
 * Evaluates a single ShapeNode primitive into an EvaluatedPrimitive.
 */
export function evaluateShapeNode(shape: ShapeNode): EvaluatedPrimitive {
  switch (shape.kind) {
    case 'rect': {
      const vertices = sampleRectVertices(shape.x, shape.y, shape.width, shape.height, shape.rx);
      return {
        kind: 'path',
        d: rectToSvgPathD(shape.x, shape.y, shape.width, shape.height, shape.rx),
        closed: true,
        vertices,
      };
    }
    case 'ellipse': {
      const vertices = sampleEllipseVertices(shape.cx, shape.cy, shape.rx, shape.ry);
      return {
        kind: 'path',
        d: ellipseToSvgPathD(shape.cx, shape.cy, shape.rx, shape.ry),
        closed: true,
        vertices,
      };
    }
    case 'polygon': {
      const vertices = buildPolygonVertices(
        shape.cx,
        shape.cy,
        shape.radius,
        shape.innerRadius,
        shape.sides,
        shape.isStar,
        shape.rotation,
      );
      return {
        kind: 'path',
        d: pointsToPathD(vertices, true),
        closed: true,
        vertices,
      };
    }
    case 'path': {
      const vertices = sampleCubicPoints(shape.points, shape.closed);
      return {
        kind: 'path',
        d: cubicPointsToPathD(shape.points, shape.closed),
        closed: shape.closed,
        vertices,
      };
    }
    case 'text': {
      return {
        kind: 'text',
        x: shape.x,
        y: shape.y,
        content: shape.content,
        fontSize: shape.fontSize,
        fontWeight: shape.fontWeight,
        letterSpacing: shape.letterSpacing,
        fontFamily: shape.fontFamily,
        align: shape.align,
      };
    }
  }
}

function subdividePolyline(points: readonly Point2D[], closed: boolean, maxSegmentLength = 10): Point2D[] {
  if (points.length < 2) return [...points];
  const result: Point2D[] = [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.min(24, Math.ceil(dist / maxSegmentLength)));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      result.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }
  if (!closed) {
    result.push(points[points.length - 1]!);
  }
  return result;
}

function applyPerturbModifier(
  instances: readonly EvaluatedInstance[],
  mod: PerturbModifier,
): EvaluatedInstance[] {
  if (Math.abs(mod.amplitude) < 0.01) return [...instances];
  return instances.map((inst, instIdx) => {
    if (inst.primitive.kind !== 'path' || inst.primitive.vertices.length < 2) {
      return inst;
    }
    const dense = subdividePolyline(inst.primitive.vertices, inst.primitive.closed, 12);
    const rng = mulberry32(mod.seed + instIdx * 97 + 13);
    const n = dense.length;
    const perturbed: Point2D[] = dense.map((pt, i) => {
      const prev = dense[(i - 1 + n) % n]!;
      const next = dense[(i + 1) % n]!;
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const phase = (i / Math.max(1, n)) * Math.PI * 2 * Math.max(0.5, mod.frequency);
      const offset =
        mod.mode === 'wave'
          ? Math.sin(phase + mod.seed * 0.37) * mod.amplitude
          : (rng() * 2 - 1) * mod.amplitude;
      return {
        x: pt.x + nx * offset,
        y: pt.y + ny * offset,
      };
    });
    const nextPrimitive: EvaluatedPrimitive = {
      kind: 'path',
      d: pointsToPathD(perturbed, inst.primitive.closed),
      closed: inst.primitive.closed,
      vertices: perturbed,
    };
    return {
      ...inst,
      primitive: nextPrimitive,
      bounds: computeInstanceBounds(nextPrimitive, inst.matrix),
    };
  });
}

function applyTransformModifier(
  instances: readonly EvaluatedInstance[],
  mod: TransformModifier,
): EvaluatedInstance[] {
  const combinedBounds = mergeBounds(instances.map((i) => i.bounds));
  const pivotX = combinedBounds ? combinedBounds.x + combinedBounds.width / 2 : 0;
  const pivotY = combinedBounds ? combinedBounds.y + combinedBounds.height / 2 : 0;
  const m = multiplyMatrices(
    translateMatrix(mod.tx, mod.ty),
    multiplyMatrices(
      rotateAroundMatrix(mod.rotation, pivotX, pivotY),
      scaleAroundMatrix(mod.scaleX, mod.scaleY, pivotX, pivotY),
    ),
  );
  return instances.map((inst) => {
    const matrix = multiplyMatrices(m, inst.matrix);
    return {
      ...inst,
      matrix,
      bounds: computeInstanceBounds(inst.primitive, matrix),
    };
  });
}

function applyRadialArrayModifier(
  instances: readonly EvaluatedInstance[],
  mod: RadialArrayModifier,
): EvaluatedInstance[] {
  const count = Math.max(1, Math.min(72, Math.round(mod.count)));
  const combinedBounds = mergeBounds(instances.map((i) => i.bounds));
  const srcCx = combinedBounds ? combinedBounds.x + combinedBounds.width / 2 : mod.centerX;
  const srcCy = combinedBounds ? combinedBounds.y + combinedBounds.height / 2 : mod.centerY;
  const span = mod.endAngle - mod.startAngle;
  const fullCircle = Math.abs(Math.abs(span) - 360) < 0.01;
  const stepAngle =
    count === 1 ? 0 : fullCircle ? span / count : span / Math.max(1, count - 1);

  const out: EvaluatedInstance[] = [];
  for (let i = 0; i < count; i += 1) {
    const deg = mod.startAngle + stepAngle * i;
    const rad = ((deg - 90) * Math.PI) / 180;
    const targetX = mod.centerX + Math.cos(rad) * mod.radius;
    const targetY = mod.centerY + Math.sin(rad) * mod.radius;
    const scaleFactor = Math.max(0.1, Math.pow(mod.scaleDecay, i));

    let m = translateMatrix(-srcCx, -srcCy);
    if (Math.abs(scaleFactor - 1) > 1e-5) {
      m = multiplyMatrices(scaleMatrix(scaleFactor, scaleFactor), m);
    }
    if (mod.rotateItems) {
      m = multiplyMatrices(rotateMatrix(deg), m);
    }
    m = multiplyMatrices(translateMatrix(targetX, targetY), m);

    for (const inst of instances) {
      const matrix = multiplyMatrices(m, inst.matrix);
      out.push({
        ...inst,
        key: `${inst.key}_ra${i}`,
        matrix,
        bounds: computeInstanceBounds(inst.primitive, matrix),
      });
    }
  }
  return out;
}

function applyGridRepeatModifier(
  instances: readonly EvaluatedInstance[],
  mod: GridRepeatModifier,
): EvaluatedInstance[] {
  const cols = Math.max(1, Math.min(16, Math.round(mod.columns)));
  const rows = Math.max(1, Math.min(16, Math.round(mod.rows)));
  const combinedBounds = mergeBounds(instances.map((i) => i.bounds));
  const srcCx = combinedBounds ? combinedBounds.x + combinedBounds.width / 2 : 0;
  const srcCy = combinedBounds ? combinedBounds.y + combinedBounds.height / 2 : 0;

  const out: EvaluatedInstance[] = [];
  for (let r = 0; r < rows; r += 1) {
    const rowOffset = r % 2 === 1 ? mod.staggerX : 0;
    for (let c = 0; c < cols; c += 1) {
      const dx = (c - (cols - 1) / 2) * mod.spacingX + rowOffset;
      const dy = (r - (rows - 1) / 2) * mod.spacingY;
      const idx = r * cols + c;
      const scaleFactor = Math.max(0.15, 1 + idx * mod.scaleStep);
      const m = multiplyMatrices(
        translateMatrix(dx, dy),
        scaleAroundMatrix(scaleFactor, scaleFactor, srcCx, srcCy),
      );
      for (const inst of instances) {
        const matrix = multiplyMatrices(m, inst.matrix);
        out.push({
          ...inst,
          key: `${inst.key}_gr${r}_${c}`,
          matrix,
          bounds: computeInstanceBounds(inst.primitive, matrix),
        });
      }
    }
  }
  return out;
}

function applyMirrorModifier(
  instances: readonly EvaluatedInstance[],
  mod: MirrorModifier,
): EvaluatedInstance[] {
  const mirrors: Array<{ readonly tag: string; readonly matrix: AffineMatrix }> = [];
  if (mod.keepOriginal) {
    mirrors.push({ tag: 'o', matrix: IDENTITY_MATRIX });
  }
  if (mod.axis === 'horizontal' || mod.axis === 'both') {
    mirrors.push({
      tag: 'mx',
      matrix: scaleAroundMatrix(-1, 1, mod.centerX, mod.centerY),
    });
  }
  if (mod.axis === 'vertical' || mod.axis === 'both') {
    mirrors.push({
      tag: 'my',
      matrix: scaleAroundMatrix(1, -1, mod.centerX, mod.centerY),
    });
  }
  if (mod.axis === 'both') {
    mirrors.push({
      tag: 'mxy',
      matrix: scaleAroundMatrix(-1, -1, mod.centerX, mod.centerY),
    });
  }

  const out: EvaluatedInstance[] = [];
  for (const branch of mirrors) {
    for (const inst of instances) {
      const matrix = multiplyMatrices(branch.matrix, inst.matrix);
      out.push({
        ...inst,
        key: `${inst.key}_${branch.tag}`,
        matrix,
        bounds: computeInstanceBounds(inst.primitive, matrix),
      });
    }
  }
  return out;
}

function applyStyleModifier(
  instances: readonly EvaluatedInstance[],
  mod: StyleModifier,
): EvaluatedInstance[] {
  const nextStyle: EvaluatedStyle = {
    fill: mod.fill,
    fillOpacity: mod.fillOpacity,
    stroke: mod.stroke,
    strokeWidth: mod.strokeWidth,
    strokeOpacity: mod.strokeOpacity,
    strokeDasharray: mod.strokeDasharray,
    lineCap: mod.lineCap,
  };
  return instances.map((inst) => ({
    ...inst,
    style: nextStyle,
  }));
}

function applyShadowBlurModifier(
  instances: readonly EvaluatedInstance[],
  mod: ShadowBlurModifier,
  layerId: string,
  defs: EvaluatedFilterDef[],
): EvaluatedInstance[] {
  const filterId = `gr-flt-${layerId.replace(/[^a-zA-Z0-9_-]/g, '')}-${mod.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  defs.push({
    id: filterId,
    blur: mod.blur,
    shadowX: mod.shadowX,
    shadowY: mod.shadowY,
    shadowBlur: mod.shadowBlur,
    shadowColor: mod.shadowColor,
    shadowOpacity: mod.shadowOpacity,
  });
  return instances.map((inst) => ({
    ...inst,
    filterId,
  }));
}

export function evaluateModifierPipeline(
  baseInstances: readonly EvaluatedInstance[],
  modifiers: readonly ModifierNode[],
  layerId: string,
  defs: EvaluatedFilterDef[],
): EvaluatedInstance[] {
  let current = [...baseInstances];
  for (const mod of modifiers) {
    if (!mod.enabled) continue;
    switch (mod.type) {
      case 'transform':
        current = applyTransformModifier(current, mod);
        break;
      case 'radial_array':
        current = applyRadialArrayModifier(current, mod);
        break;
      case 'grid_repeat':
        current = applyGridRepeatModifier(current, mod);
        break;
      case 'mirror':
        current = applyMirrorModifier(current, mod);
        break;
      case 'style':
        current = applyStyleModifier(current, mod);
        break;
      case 'shadow_blur':
        current = applyShadowBlurModifier(current, mod, layerId, defs);
        break;
      case 'perturb':
        current = applyPerturbModifier(current, mod);
        break;
    }
  }
  return current;
}

export function evaluateLayer(
  layer: ProceduralLayer,
  defs: EvaluatedFilterDef[],
): EvaluatedLayer {
  const basePrimitive = evaluateShapeNode(layer.shape);
  const baseInstance: EvaluatedInstance = {
    key: `${layer.id}_0`,
    primitive: basePrimitive,
    matrix: IDENTITY_MATRIX,
    style: DEFAULT_STYLE,
    filterId: null,
    bounds: computeInstanceBounds(basePrimitive, IDENTITY_MATRIX),
  };
  const instances = evaluateModifierPipeline([baseInstance], layer.modifiers, layer.id, defs);
  return {
    layerId: layer.id,
    name: layer.name,
    visible: layer.visible,
    locked: layer.locked,
    opacity: layer.opacity,
    blendMode: layer.blendMode,
    instances,
    bounds: mergeBounds(instances.map((i) => i.bounds)),
  };
}

export function evaluateArtboard(artboard: Artboard): EvaluatedArtboard {
  const defs: EvaluatedFilterDef[] = [];
  const layers = artboard.layers.map((layer) => evaluateLayer(layer, defs));
  let totalInstances = 0;
  let totalNodes = 0;
  for (let i = 0; i < artboard.layers.length; i += 1) {
    totalNodes += 1 + artboard.layers[i]!.modifiers.length;
    if (layers[i]!.visible) {
      totalInstances += layers[i]!.instances.length;
    }
  }
  return {
    artboard,
    layers,
    defs,
    totalInstances,
    totalNodes,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Deterministically serializes an Artboard into clean, standalone W3C SVG 1.1 markup.
 */
export function serializeArtboardToSvg(artboard: Artboard): string {
  const evaluated = evaluateArtboard(artboard);
  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(artboard.width)}" height="${fmt(artboard.height)}" viewBox="0 0 ${fmt(artboard.width)} ${fmt(artboard.height)}">`,
  );
  lines.push(`  <title>${escapeXml(artboard.name)}</title>`);

  if (evaluated.defs.length > 0) {
    lines.push('  <defs>');
    for (const def of evaluated.defs) {
      lines.push(
        `    <filter id="${escapeXml(def.id)}" x="-40%" y="-40%" width="180%" height="180%">`,
      );
      if (def.blur > 0.05) {
        lines.push(`      <feGaussianBlur in="SourceGraphic" stdDeviation="${fmt(def.blur)}" result="blurred" />`);
      }
      if (def.shadowOpacity > 0.01 && (def.shadowBlur > 0 || def.shadowX !== 0 || def.shadowY !== 0)) {
        lines.push(
          `      <feDropShadow dx="${fmt(def.shadowX)}" dy="${fmt(def.shadowY)}" stdDeviation="${fmt(def.shadowBlur)}" flood-color="${escapeXml(def.shadowColor)}" flood-opacity="${fmt(def.shadowOpacity)}" />`,
        );
      }
      lines.push('    </filter>');
    }
    lines.push('  </defs>');
  }

  lines.push(
    `  <rect width="${fmt(artboard.width)}" height="${fmt(artboard.height)}" fill="${escapeXml(artboard.background)}" />`,
  );

  for (const layer of evaluated.layers) {
    if (!layer.visible) continue;
    const blendAttr =
      layer.blendMode !== 'normal' ? ` style="mix-blend-mode:${layer.blendMode}"` : '';
    const opacityAttr = layer.opacity < 0.999 ? ` opacity="${fmt(layer.opacity)}"` : '';
    lines.push(
      `  <g id="${escapeXml(layer.layerId)}" data-layer-name="${escapeXml(layer.name)}"${opacityAttr}${blendAttr}>`,
    );
    for (const inst of layer.instances) {
      const transform = matrixToSvgTransform(inst.matrix);
      const transformAttr = transform ? ` transform="${transform}"` : '';
      const filterAttr = inst.filterId ? ` filter="url(#${escapeXml(inst.filterId)})"` : '';
      const dashAttr = inst.style.strokeDasharray.trim()
        ? ` stroke-dasharray="${escapeXml(inst.style.strokeDasharray.trim())}"`
        : '';
      const strokeAttr =
        inst.style.stroke !== 'none' && inst.style.strokeWidth > 0
          ? ` stroke="${escapeXml(inst.style.stroke)}" stroke-width="${fmt(inst.style.strokeWidth)}" stroke-opacity="${fmt(inst.style.strokeOpacity)}" stroke-linecap="${inst.style.lineCap}" stroke-linejoin="round"${dashAttr}`
          : ' stroke="none"';
      const fillAttr =
        inst.style.fill !== 'none'
          ? ` fill="${escapeXml(inst.style.fill)}" fill-opacity="${fmt(inst.style.fillOpacity)}"`
          : ' fill="none"';

      if (inst.primitive.kind === 'path') {
        lines.push(
          `    <path d="${inst.primitive.d}"${fillAttr}${strokeAttr}${transformAttr}${filterAttr} />`,
        );
      } else {
        const anchor = inst.primitive.align;
        lines.push(
          `    <text x="${fmt(inst.primitive.x)}" y="${fmt(inst.primitive.y)}" font-size="${fmt(inst.primitive.fontSize)}" font-weight="${inst.primitive.fontWeight}" letter-spacing="${fmt(inst.primitive.letterSpacing)}" font-family="${escapeXml(inst.primitive.fontFamily)}" text-anchor="${anchor}"${fillAttr}${strokeAttr}${transformAttr}${filterAttr}>${escapeXml(inst.primitive.content)}</text>`,
        );
      }
    }
    lines.push('  </g>');
  }

  lines.push('</svg>');
  return lines.join('\n');
}

/**
 * Translates a shape node in place by (dx, dy) for direct viewport manipulation.
 */
export function translateShapeNode(shape: ShapeNode, dx: number, dy: number): ShapeNode {
  switch (shape.kind) {
    case 'rect':
      return { ...shape, x: Math.round((shape.x + dx) * 10) / 10, y: Math.round((shape.y + dy) * 10) / 10 };
    case 'ellipse':
      return { ...shape, cx: Math.round((shape.cx + dx) * 10) / 10, cy: Math.round((shape.cy + dy) * 10) / 10 };
    case 'polygon':
      return { ...shape, cx: Math.round((shape.cx + dx) * 10) / 10, cy: Math.round((shape.cy + dy) * 10) / 10 };
    case 'text':
      return { ...shape, x: Math.round((shape.x + dx) * 10) / 10, y: Math.round((shape.y + dy) * 10) / 10 };
    case 'path':
      return {
        ...shape,
        points: shape.points.map((pt) => ({
          x: Math.round((pt.x + dx) * 10) / 10,
          y: Math.round((pt.y + dy) * 10) / 10,
          handleInX: Math.round((pt.handleInX + dx) * 10) / 10,
          handleInY: Math.round((pt.handleInY + dy) * 10) / 10,
          handleOutX: Math.round((pt.handleOutX + dx) * 10) / 10,
          handleOutY: Math.round((pt.handleOutY + dy) * 10) / 10,
        })),
      };
  }
}

/**
 * Uniformly scales a shape node around its local geometric center.
 */
export function scaleShapeNode(shape: ShapeNode, scaleFactor: number): ShapeNode {
  const s = Math.max(0.2, Math.min(5, scaleFactor));
  switch (shape.kind) {
    case 'rect': {
      const cx = shape.x + shape.width / 2;
      const cy = shape.y + shape.height / 2;
      const nextW = Math.max(8, Math.round(shape.width * s * 10) / 10);
      const nextH = Math.max(8, Math.round(shape.height * s * 10) / 10);
      return {
        ...shape,
        x: Math.round((cx - nextW / 2) * 10) / 10,
        y: Math.round((cy - nextH / 2) * 10) / 10,
        width: nextW,
        height: nextH,
        rx: Math.round(shape.rx * s * 10) / 10,
      };
    }
    case 'ellipse':
      return {
        ...shape,
        rx: Math.max(4, Math.round(shape.rx * s * 10) / 10),
        ry: Math.max(4, Math.round(shape.ry * s * 10) / 10),
      };
    case 'polygon':
      return {
        ...shape,
        radius: Math.max(8, Math.round(shape.radius * s * 10) / 10),
        innerRadius: Math.max(4, Math.round(shape.innerRadius * s * 10) / 10),
      };
    case 'text':
      return {
        ...shape,
        fontSize: Math.max(8, Math.min(240, Math.round(shape.fontSize * s))),
      };
    case 'path': {
      if (shape.points.length === 0) return shape;
      const cx = shape.points.reduce((acc, p) => acc + p.x, 0) / shape.points.length;
      const cy = shape.points.reduce((acc, p) => acc + p.y, 0) / shape.points.length;
      return {
        ...shape,
        points: shape.points.map((pt) => ({
          x: Math.round((cx + (pt.x - cx) * s) * 10) / 10,
          y: Math.round((cy + (pt.y - cy) * s) * 10) / 10,
          handleInX: Math.round((cx + (pt.handleInX - cx) * s) * 10) / 10,
          handleInY: Math.round((cy + (pt.handleInY - cy) * s) * 10) / 10,
          handleOutX: Math.round((cx + (pt.handleOutX - cx) * s) * 10) / 10,
          handleOutY: Math.round((cy + (pt.handleOutY - cy) * s) * 10) / 10,
        })),
      };
    }
  }
}
