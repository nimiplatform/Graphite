import type {
  Artboard,
  GraphiteWorkspace,
  ModifierNode,
  ModifierType,
  ProceduralLayer,
  ShapeNode,
} from './types';

let idCounter = 1;

export function createId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function createDefaultModifier(
  type: ModifierType,
  artboardWidth = 800,
  artboardHeight = 600,
): ModifierNode {
  const cx = Math.round(artboardWidth / 2);
  const cy = Math.round(artboardHeight / 2);
  const id = createId('mod');

  switch (type) {
    case 'transform':
      return {
        id,
        type: 'transform',
        enabled: true,
        tx: 0,
        ty: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      };
    case 'radial_array':
      return {
        id,
        type: 'radial_array',
        enabled: true,
        count: 8,
        radius: 110,
        centerX: cx,
        centerY: cy,
        startAngle: 0,
        endAngle: 360,
        rotateItems: true,
        scaleDecay: 1,
      };
    case 'grid_repeat':
      return {
        id,
        type: 'grid_repeat',
        enabled: true,
        columns: 3,
        rows: 3,
        spacingX: 72,
        spacingY: 72,
        staggerX: 0,
        scaleStep: 0,
      };
    case 'mirror':
      return {
        id,
        type: 'mirror',
        enabled: true,
        axis: 'horizontal',
        centerX: cx,
        centerY: cy,
        keepOriginal: true,
      };
    case 'style':
      return {
        id,
        type: 'style',
        enabled: true,
        fill: '#65bbe5',
        fillOpacity: 0.85,
        stroke: '#e6f6ff',
        strokeWidth: 1.5,
        strokeOpacity: 0.9,
        strokeDasharray: '',
        lineCap: 'round',
      };
    case 'shadow_blur':
      return {
        id,
        type: 'shadow_blur',
        enabled: true,
        blur: 0,
        shadowX: 0,
        shadowY: 6,
        shadowBlur: 12,
        shadowColor: '#00a8ff',
        shadowOpacity: 0.45,
      };
    case 'perturb':
      return {
        id,
        type: 'perturb',
        enabled: true,
        mode: 'wave',
        amplitude: 6,
        frequency: 4,
        seed: 7,
      };
  }
}

export function createLayerFromTool(
  kind: ShapeNode['kind'],
  x: number,
  y: number,
  index: number,
): ProceduralLayer {
  const palette = ['#65bbe5', '#68c587', '#e4bb72', '#af81eb', '#2dd4bf', '#ce6ea7'];
  const fill = palette[index % palette.length]!;
  let shape: ShapeNode;
  let name: string;

  switch (kind) {
    case 'rect':
      name = `Rectangle ${index + 1}`;
      shape = { kind: 'rect', x: Math.round(x - 60), y: Math.round(y - 45), width: 120, height: 90, rx: 12 };
      break;
    case 'ellipse':
      name = `Ellipse ${index + 1}`;
      shape = { kind: 'ellipse', cx: Math.round(x), cy: Math.round(y), rx: 56, ry: 56 };
      break;
    case 'polygon':
      name = `Star Polygon ${index + 1}`;
      shape = {
        kind: 'polygon',
        cx: Math.round(x),
        cy: Math.round(y),
        radius: 64,
        innerRadius: 30,
        sides: 6,
        isStar: true,
        rotation: 0,
      };
      break;
    case 'path':
      name = `Bezier Curve ${index + 1}`;
      shape = {
        kind: 'path',
        closed: false,
        points: [
          {
            x: Math.round(x - 90),
            y: Math.round(y + 24),
            handleInX: Math.round(x - 110),
            handleInY: Math.round(y + 24),
            handleOutX: Math.round(x - 40),
            handleOutY: Math.round(y - 60),
          },
          {
            x: Math.round(x),
            y: Math.round(y - 10),
            handleInX: Math.round(x - 30),
            handleInY: Math.round(y - 10),
            handleOutX: Math.round(x + 30),
            handleOutY: Math.round(y - 10),
          },
          {
            x: Math.round(x + 90),
            y: Math.round(y + 24),
            handleInX: Math.round(x + 40),
            handleInY: Math.round(y + 68),
            handleOutX: Math.round(x + 110),
            handleOutY: Math.round(y + 24),
          },
        ],
      };
      break;
    case 'text':
      name = `Label ${index + 1}`;
      shape = {
        kind: 'text',
        x: Math.round(x),
        y: Math.round(y),
        content: 'GRAPHITE',
        fontSize: 28,
        fontWeight: 700,
        letterSpacing: 4,
        fontFamily: 'Inter, system-ui, sans-serif',
        align: 'middle',
      };
      break;
  }

  return {
    id: createId('layer'),
    name,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    shape,
    modifiers: [
      {
        id: createId('mod'),
        type: 'style',
        enabled: true,
        fill: kind === 'path' ? 'none' : fill,
        fillOpacity: kind === 'text' ? 1 : 0.85,
        stroke: kind === 'path' ? fill : '#f0f8ff',
        strokeWidth: kind === 'path' ? 4 : kind === 'text' ? 0 : 1.5,
        strokeOpacity: 0.9,
        strokeDasharray: '',
        lineCap: 'round',
      },
    ],
  };
}

export function createStarterArtboards(): readonly Artboard[] {
  const now = '2026-01-15T12:00:00.000Z';

  // 1. Geometric Solar Emblem
  const solarEmblem: Artboard = {
    id: 'art_solar_emblem',
    name: 'Geometric Solar Emblem',
    width: 800,
    height: 600,
    background: '#131922',
    showGrid: true,
    gridSize: 20,
    snapToGrid: true,
    createdAt: now,
    updatedAt: now,
    layers: [
      {
        id: 'layer_solar_orbit',
        name: 'Orbital Meridian Ring',
        visible: true,
        locked: false,
        opacity: 0.85,
        blendMode: 'normal',
        shape: { kind: 'ellipse', cx: 400, cy: 270, rx: 186, ry: 186 },
        modifiers: [
          {
            id: 'mod_solar_orbit_style',
            type: 'style',
            enabled: true,
            fill: '#1b2838',
            fillOpacity: 0.35,
            stroke: '#65bbe5',
            strokeWidth: 1.5,
            strokeOpacity: 0.55,
            strokeDasharray: '6 6',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_solar_rays',
        name: 'Procedural Solar Rays',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'screen',
        shape: {
          kind: 'polygon',
          cx: 400,
          cy: 270,
          radius: 34,
          innerRadius: 10,
          sides: 3,
          isStar: false,
          rotation: 0,
        },
        modifiers: [
          {
            id: 'mod_solar_rays_radial',
            type: 'radial_array',
            enabled: true,
            count: 16,
            radius: 138,
            centerX: 400,
            centerY: 270,
            startAngle: 0,
            endAngle: 360,
            rotateItems: true,
            scaleDecay: 1,
          },
          {
            id: 'mod_solar_rays_style',
            type: 'style',
            enabled: true,
            fill: '#e4bb72',
            fillOpacity: 0.88,
            stroke: '#fff3d6',
            strokeWidth: 1,
            strokeOpacity: 0.75,
            strokeDasharray: '',
            lineCap: 'round',
          },
          {
            id: 'mod_solar_rays_glow',
            type: 'shadow_blur',
            enabled: true,
            blur: 0,
            shadowX: 0,
            shadowY: 0,
            shadowBlur: 10,
            shadowColor: '#e4bb72',
            shadowOpacity: 0.45,
          },
        ],
      },
      {
        id: 'layer_solar_octagram',
        name: 'Cobalt Framing Star',
        visible: true,
        locked: false,
        opacity: 0.92,
        blendMode: 'normal',
        shape: {
          kind: 'polygon',
          cx: 400,
          cy: 270,
          radius: 108,
          innerRadius: 68,
          sides: 8,
          isStar: true,
          rotation: 22.5,
        },
        modifiers: [
          {
            id: 'mod_solar_octa_style',
            type: 'style',
            enabled: true,
            fill: '#233b54',
            fillOpacity: 0.85,
            stroke: '#65bbe5',
            strokeWidth: 2.5,
            strokeOpacity: 0.95,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_solar_wings',
        name: 'Symmetry Horizon Wings',
        visible: true,
        locked: false,
        opacity: 0.9,
        blendMode: 'normal',
        shape: {
          kind: 'path',
          closed: false,
          points: [
            { x: 168, y: 270, handleInX: 168, handleInY: 270, handleOutX: 215, handleOutY: 220 },
            { x: 266, y: 246, handleInX: 242, handleInY: 230, handleOutX: 290, handleOutY: 264 },
            { x: 318, y: 270, handleInX: 300, handleInY: 270, handleOutX: 318, handleOutY: 270 },
          ],
        },
        modifiers: [
          {
            id: 'mod_solar_wings_mirror',
            type: 'mirror',
            enabled: true,
            axis: 'both',
            centerX: 400,
            centerY: 270,
            keepOriginal: true,
          },
          {
            id: 'mod_solar_wings_style',
            type: 'style',
            enabled: true,
            fill: 'none',
            fillOpacity: 0,
            stroke: '#68c587',
            strokeWidth: 2.5,
            strokeOpacity: 0.85,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_solar_core',
        name: 'Solar Prism Core',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        shape: { kind: 'ellipse', cx: 400, cy: 270, rx: 46, ry: 46 },
        modifiers: [
          {
            id: 'mod_solar_core_style',
            type: 'style',
            enabled: true,
            fill: '#e4bb72',
            fillOpacity: 0.96,
            stroke: '#131922',
            strokeWidth: 4,
            strokeOpacity: 1,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_solar_title',
        name: 'Emblem Typography',
        visible: true,
        locked: false,
        opacity: 0.94,
        blendMode: 'normal',
        shape: {
          kind: 'text',
          x: 400,
          y: 518,
          content: 'SOLAR STUDIO // 01',
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: 7,
          fontFamily: 'Inter, system-ui, sans-serif',
          align: 'middle',
        },
        modifiers: [
          {
            id: 'mod_solar_title_style',
            type: 'style',
            enabled: true,
            fill: '#d9eefb',
            fillOpacity: 0.95,
            stroke: 'none',
            strokeWidth: 0,
            strokeOpacity: 0,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
    ],
  };

  // 2. Isometric Tech Badge
  const isoBadge: Artboard = {
    id: 'art_isometric_badge',
    name: 'Isometric Tech Badge',
    width: 800,
    height: 600,
    background: '#11161d',
    showGrid: true,
    gridSize: 20,
    snapToGrid: true,
    createdAt: now,
    updatedAt: now,
    layers: [
      {
        id: 'layer_iso_matrix',
        name: 'Circuit Matrix Dots',
        visible: true,
        locked: false,
        opacity: 0.55,
        blendMode: 'normal',
        shape: { kind: 'ellipse', cx: 400, cy: 280, rx: 3.5, ry: 3.5 },
        modifiers: [
          {
            id: 'mod_iso_grid',
            type: 'grid_repeat',
            enabled: true,
            columns: 9,
            rows: 6,
            spacingX: 62,
            spacingY: 54,
            staggerX: 31,
            scaleStep: 0,
          },
          {
            id: 'mod_iso_grid_style',
            type: 'style',
            enabled: true,
            fill: '#65bbe5',
            fillOpacity: 0.6,
            stroke: 'none',
            strokeWidth: 0,
            strokeOpacity: 0,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_iso_outer_hex',
        name: 'Hex Shield Frame',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        shape: {
          kind: 'polygon',
          cx: 400,
          cy: 270,
          radius: 164,
          innerRadius: 120,
          sides: 6,
          isStar: false,
          rotation: 0,
        },
        modifiers: [
          {
            id: 'mod_iso_outer_style',
            type: 'style',
            enabled: true,
            fill: '#1b2430',
            fillOpacity: 0.92,
            stroke: '#00a8ff',
            strokeWidth: 4,
            strokeOpacity: 0.95,
            strokeDasharray: '',
            lineCap: 'round',
          },
          {
            id: 'mod_iso_outer_glow',
            type: 'shadow_blur',
            enabled: true,
            blur: 0,
            shadowX: 0,
            shadowY: 10,
            shadowBlur: 18,
            shadowColor: '#00a8ff',
            shadowOpacity: 0.35,
          },
        ],
      },
      {
        id: 'layer_iso_brackets',
        name: 'Mirrored Guard Rails',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'normal',
        shape: { kind: 'rect', x: 254, y: 230, width: 34, height: 80, rx: 8 },
        modifiers: [
          {
            id: 'mod_iso_brackets_mirror',
            type: 'mirror',
            enabled: true,
            axis: 'horizontal',
            centerX: 400,
            centerY: 270,
            keepOriginal: true,
          },
          {
            id: 'mod_iso_brackets_style',
            type: 'style',
            enabled: true,
            fill: '#68c587',
            fillOpacity: 0.25,
            stroke: '#68c587',
            strokeWidth: 2.5,
            strokeOpacity: 0.95,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_iso_inner_cube',
        name: 'Inner Isometric Core',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        shape: {
          kind: 'polygon',
          cx: 400,
          cy: 270,
          radius: 82,
          innerRadius: 48,
          sides: 6,
          isStar: false,
          rotation: 30,
        },
        modifiers: [
          {
            id: 'mod_iso_inner_style',
            type: 'style',
            enabled: true,
            fill: '#2dd4bf',
            fillOpacity: 0.28,
            stroke: '#65bbe5',
            strokeWidth: 3,
            strokeOpacity: 1,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_iso_label',
        name: 'Badge Wordmark',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        shape: {
          kind: 'text',
          x: 400,
          y: 505,
          content: 'GRAPHITE NODE CORE',
          fontSize: 21,
          fontWeight: 700,
          letterSpacing: 6,
          fontFamily: 'Inter, system-ui, sans-serif',
          align: 'middle',
        },
        modifiers: [
          {
            id: 'mod_iso_label_style',
            type: 'style',
            enabled: true,
            fill: '#e6f5ff',
            fillOpacity: 1,
            stroke: 'none',
            strokeWidth: 0,
            strokeOpacity: 0,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
    ],
  };

  // 3. Radial Mandala Pattern
  const radialMandala: Artboard = {
    id: 'art_radial_mandala',
    name: 'Radial Mandala Pattern',
    width: 800,
    height: 600,
    background: '#10151d',
    showGrid: false,
    gridSize: 20,
    snapToGrid: true,
    createdAt: now,
    updatedAt: now,
    layers: [
      {
        id: 'layer_mandala_wave_ring',
        name: 'Wave-Perturbed Halo',
        visible: true,
        locked: false,
        opacity: 0.8,
        blendMode: 'screen',
        shape: { kind: 'ellipse', cx: 400, cy: 300, rx: 212, ry: 212 },
        modifiers: [
          {
            id: 'mod_mandala_perturb',
            type: 'perturb',
            enabled: true,
            mode: 'wave',
            amplitude: 9,
            frequency: 12,
            seed: 3,
          },
          {
            id: 'mod_mandala_wave_style',
            type: 'style',
            enabled: true,
            fill: '#1e3547',
            fillOpacity: 0.35,
            stroke: '#65bbe5',
            strokeWidth: 2,
            strokeOpacity: 0.85,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_mandala_outer_petals',
        name: '16-Fold Teal Petals',
        visible: true,
        locked: false,
        opacity: 0.92,
        blendMode: 'screen',
        shape: { kind: 'ellipse', cx: 400, cy: 300, rx: 18, ry: 64 },
        modifiers: [
          {
            id: 'mod_mandala_outer_radial',
            type: 'radial_array',
            enabled: true,
            count: 16,
            radius: 132,
            centerX: 400,
            centerY: 300,
            startAngle: 0,
            endAngle: 360,
            rotateItems: true,
            scaleDecay: 1,
          },
          {
            id: 'mod_mandala_outer_style',
            type: 'style',
            enabled: true,
            fill: '#2dd4bf',
            fillOpacity: 0.22,
            stroke: '#68c587',
            strokeWidth: 2,
            strokeOpacity: 0.9,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_mandala_inner_lotus',
        name: '8-Fold Gold Star Lotus',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'normal',
        shape: {
          kind: 'polygon',
          cx: 400,
          cy: 300,
          radius: 38,
          innerRadius: 16,
          sides: 4,
          isStar: true,
          rotation: 0,
        },
        modifiers: [
          {
            id: 'mod_mandala_inner_radial',
            type: 'radial_array',
            enabled: true,
            count: 8,
            radius: 74,
            centerX: 400,
            centerY: 300,
            startAngle: 22.5,
            endAngle: 382.5,
            rotateItems: true,
            scaleDecay: 1,
          },
          {
            id: 'mod_mandala_inner_style',
            type: 'style',
            enabled: true,
            fill: '#e4bb72',
            fillOpacity: 0.35,
            stroke: '#e4bb72',
            strokeWidth: 2,
            strokeOpacity: 0.95,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
      {
        id: 'layer_mandala_jewel',
        name: 'Central Cobalt Jewel',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        shape: {
          kind: 'polygon',
          cx: 400,
          cy: 300,
          radius: 42,
          innerRadius: 24,
          sides: 8,
          isStar: true,
          rotation: 0,
        },
        modifiers: [
          {
            id: 'mod_mandala_jewel_style',
            type: 'style',
            enabled: true,
            fill: '#00a8ff',
            fillOpacity: 0.9,
            stroke: '#f0f9ff',
            strokeWidth: 2,
            strokeOpacity: 1,
            strokeDasharray: '',
            lineCap: 'round',
          },
        ],
      },
    ],
  };

  return [solarEmblem, isoBadge, radialMandala];
}

export function createStarterWorkspace(): GraphiteWorkspace {
  const artboards = createStarterArtboards();
  return {
    schemaVersion: 1,
    activeArtboardId: artboards[0]!.id,
    artboards,
  };
}
