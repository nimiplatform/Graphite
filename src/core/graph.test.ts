import { describe, expect, it } from 'vitest';
import { parseProjectJson, serializeProjectJson } from './export';
import {
  evaluateArtboard,
  evaluateLayer,
  evaluateShapeNode,
  serializeArtboardToSvg,
} from './graph';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';
import { createStarterWorkspace } from './presets';
import type { Artboard, EvaluatedFilterDef, ProceduralLayer } from './types';

describe('Procedural Vector Graph Engine', () => {
  it('evaluates all five primitive shape types deterministically', () => {
    const rect = evaluateShapeNode({ kind: 'rect', x: 10, y: 20, width: 100, height: 60, rx: 8 });
    expect(rect.kind).toBe('path');
    if (rect.kind === 'path') {
      expect(rect.d).toContain('M 18 20');
      expect(rect.closed).toBe(true);
    }

    const ellipse = evaluateShapeNode({ kind: 'ellipse', cx: 200, cy: 150, rx: 40, ry: 25 });
    expect(ellipse.kind).toBe('path');
    if (ellipse.kind === 'path') {
      expect(ellipse.d).toContain('A 40 25');
      expect(ellipse.vertices.length).toBeGreaterThanOrEqual(32);
    }

    const star = evaluateShapeNode({
      kind: 'polygon',
      cx: 100,
      cy: 100,
      radius: 50,
      innerRadius: 20,
      sides: 5,
      isStar: true,
      rotation: 0,
    });
    expect(star.kind).toBe('path');
    if (star.kind === 'path') {
      expect(star.vertices).toHaveLength(10);
    }

    const bezier = evaluateShapeNode({
      kind: 'path',
      closed: false,
      points: [
        { x: 0, y: 0, handleInX: 0, handleInY: 0, handleOutX: 40, handleOutY: 0 },
        { x: 100, y: 80, handleInX: 60, handleInY: 80, handleOutX: 100, handleOutY: 80 },
      ],
    });
    expect(bezier.kind).toBe('path');
    if (bezier.kind === 'path') {
      expect(bezier.d).toContain('C 40 0, 60 80, 100 80');
    }

    const text = evaluateShapeNode({
      kind: 'text',
      x: 400,
      y: 300,
      content: 'GRAPHITE',
      fontSize: 24,
      fontWeight: 700,
      letterSpacing: 4,
      fontFamily: 'Inter, sans-serif',
      align: 'middle',
    });
    expect(text.kind).toBe('text');
    if (text.kind === 'text') {
      expect(text.content).toBe('GRAPHITE');
    }
  });

  it('evaluates radial_array, grid_repeat, mirror, transform, shadow_blur, and perturb modifiers', () => {
    const baseLayer: ProceduralLayer = {
      id: 'layer_test',
      name: 'Procedural Test',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      shape: { kind: 'rect', x: 100, y: 100, width: 20, height: 20, rx: 2 },
      modifiers: [
        {
          id: 'm_transform',
          type: 'transform',
          enabled: true,
          tx: 15,
          ty: -10,
          rotation: 45,
          scaleX: 1.2,
          scaleY: 1.2,
        },
        {
          id: 'm_radial',
          type: 'radial_array',
          enabled: true,
          count: 6,
          radius: 80,
          centerX: 400,
          centerY: 300,
          startAngle: 0,
          endAngle: 360,
          rotateItems: true,
          scaleDecay: 0.95,
        },
        {
          id: 'm_mirror',
          type: 'mirror',
          enabled: true,
          axis: 'horizontal',
          centerX: 400,
          centerY: 300,
          keepOriginal: true,
        },
        {
          id: 'm_shadow',
          type: 'shadow_blur',
          enabled: true,
          blur: 1,
          shadowX: 0,
          shadowY: 4,
          shadowBlur: 8,
          shadowColor: '#00a8ff',
          shadowOpacity: 0.5,
        },
      ],
    };

    const defs: EvaluatedFilterDef[] = [];
    const evaluated = evaluateLayer(baseLayer, defs);
    expect(evaluated.instances).toHaveLength(12); // 6 radial * 2 horizontal mirror
    expect(defs).toHaveLength(1);
    expect(evaluated.instances[0]!.filterId).toBe(defs[0]!.id);
    expect(evaluated.bounds).not.toBeNull();

    // Grid Repeat + Perturb determinism check
    const gridLayer: ProceduralLayer = {
      id: 'layer_grid',
      name: 'Grid Wave',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      shape: { kind: 'ellipse', cx: 200, cy: 200, rx: 14, ry: 14 },
      modifiers: [
        {
          id: 'm_perturb',
          type: 'perturb',
          enabled: true,
          mode: 'jitter',
          amplitude: 5,
          frequency: 4,
          seed: 42,
        },
        {
          id: 'm_grid',
          type: 'grid_repeat',
          enabled: true,
          columns: 4,
          rows: 3,
          spacingX: 40,
          spacingY: 40,
          staggerX: 10,
          scaleStep: 0.02,
        },
      ],
    };

    const g1 = evaluateLayer(gridLayer, []);
    const g2 = evaluateLayer(gridLayer, []);
    expect(g1.instances).toHaveLength(12);
    expect(g1.instances[0]!.primitive).toEqual(g2.instances[0]!.primitive);
  });

  it('serializes artboards into clean standalone SVG with defs and visible layers only', () => {
    const workspace = createStarterWorkspace();
    const solar = workspace.artboards[0]!;
    const withHidden: Artboard = {
      ...solar,
      layers: solar.layers.map((layer, idx) =>
        idx === 0 ? { ...layer, visible: false } : layer,
      ),
    };

    const evaluated = evaluateArtboard(withHidden);
    expect(evaluated.totalNodes).toBeGreaterThan(10);

    const svg = serializeArtboardToSvg(withHidden);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"');
    expect(svg).toContain('<title>Geometric Solar Emblem</title>');
    expect(svg).toContain('<defs>');
    expect(svg).toContain('<feDropShadow');
    expect(svg).not.toContain(`id="${solar.layers[0]!.id}"`);
    expect(svg).toContain('SOLAR STUDIO // 01');
  });

  it('roundtrips Graphite JSON projects losslessly and rejects invalid payloads', () => {
    const workspace = createStarterWorkspace();
    const json = serializeProjectJson(workspace, '2026-06-01T00:00:00.000Z');
    const restored = parseProjectJson(json);

    expect(restored.schemaVersion).toBe(1);
    expect(restored.activeArtboardId).toBe(workspace.activeArtboardId);
    expect(restored.artboards).toHaveLength(3);
    expect(restored.artboards[1]!.name).toBe('Isometric Tech Badge');
    expect(restored.artboards[2]!.layers.length).toBe(workspace.artboards[2]!.layers.length);

    expect(() => parseProjectJson('not valid json')).toThrow(/Invalid JSON/i);
    expect(() => parseProjectJson('{"artboards":[]}')).toThrow(/at least one valid artboard/i);
  });

  it('supports undo and redo history transitions cleanly', () => {
    let h = createHistory({ count: 1 });
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);

    h = pushHistory(h, { count: 2 });
    h = pushHistory(h, { count: 3 });
    expect(h.present.count).toBe(3);
    expect(canUndo(h)).toBe(true);

    h = undoHistory(h);
    expect(h.present.count).toBe(2);
    expect(canRedo(h)).toBe(true);

    h = undoHistory(h);
    expect(h.present.count).toBe(1);
    expect(canUndo(h)).toBe(false);

    h = redoHistory(h);
    expect(h.present.count).toBe(2);

    // Pushing after undo clears future stack
    h = pushHistory(h, { count: 99 });
    expect(canRedo(h)).toBe(false);
    expect(h.present.count).toBe(99);
  });
});
