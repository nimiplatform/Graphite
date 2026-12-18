export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'lighten'
  | 'darken';

export type ToolId =
  | 'select'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'path'
  | 'text'
  | 'pan';

export type WorkspaceViewMode = 'viewport' | 'split' | 'graph';

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface CubicPoint {
  readonly x: number;
  readonly y: number;
  readonly handleInX: number;
  readonly handleInY: number;
  readonly handleOutX: number;
  readonly handleOutY: number;
}

export interface RectShapeNode {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rx: number;
}

export interface EllipseShapeNode {
  readonly kind: 'ellipse';
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export interface PolygonShapeNode {
  readonly kind: 'polygon';
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  readonly innerRadius: number;
  readonly sides: number;
  readonly isStar: boolean;
  readonly rotation: number;
}

export interface PathShapeNode {
  readonly kind: 'path';
  readonly points: readonly CubicPoint[];
  readonly closed: boolean;
}

export interface TextShapeNode {
  readonly kind: 'text';
  readonly x: number;
  readonly y: number;
  readonly content: string;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly letterSpacing: number;
  readonly fontFamily: string;
  readonly align: 'start' | 'middle' | 'end';
}

export type ShapeNode =
  | RectShapeNode
  | EllipseShapeNode
  | PolygonShapeNode
  | PathShapeNode
  | TextShapeNode;

export interface TransformModifier {
  readonly id: string;
  readonly type: 'transform';
  readonly enabled: boolean;
  readonly tx: number;
  readonly ty: number;
  readonly rotation: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

export interface RadialArrayModifier {
  readonly id: string;
  readonly type: 'radial_array';
  readonly enabled: boolean;
  readonly count: number;
  readonly radius: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly startAngle: number;
  readonly endAngle: number;
  readonly rotateItems: boolean;
  readonly scaleDecay: number;
}

export interface GridRepeatModifier {
  readonly id: string;
  readonly type: 'grid_repeat';
  readonly enabled: boolean;
  readonly columns: number;
  readonly rows: number;
  readonly spacingX: number;
  readonly spacingY: number;
  readonly staggerX: number;
  readonly scaleStep: number;
}

export interface MirrorModifier {
  readonly id: string;
  readonly type: 'mirror';
  readonly enabled: boolean;
  readonly axis: 'horizontal' | 'vertical' | 'both';
  readonly centerX: number;
  readonly centerY: number;
  readonly keepOriginal: boolean;
}

export interface StyleModifier {
  readonly id: string;
  readonly type: 'style';
  readonly enabled: boolean;
  readonly fill: string;
  readonly fillOpacity: number;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
  readonly strokeDasharray: string;
  readonly lineCap: 'butt' | 'round' | 'square';
}

export interface ShadowBlurModifier {
  readonly id: string;
  readonly type: 'shadow_blur';
  readonly enabled: boolean;
  readonly blur: number;
  readonly shadowX: number;
  readonly shadowY: number;
  readonly shadowBlur: number;
  readonly shadowColor: string;
  readonly shadowOpacity: number;
}

export interface PerturbModifier {
  readonly id: string;
  readonly type: 'perturb';
  readonly enabled: boolean;
  readonly mode: 'wave' | 'jitter';
  readonly amplitude: number;
  readonly frequency: number;
  readonly seed: number;
}

export type ModifierNode =
  | TransformModifier
  | RadialArrayModifier
  | GridRepeatModifier
  | MirrorModifier
  | StyleModifier
  | ShadowBlurModifier
  | PerturbModifier;

export type ModifierType = ModifierNode['type'];

export interface ProceduralLayer {
  readonly id: string;
  readonly name: string;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly opacity: number;
  readonly blendMode: BlendMode;
  readonly shape: ShapeNode;
  readonly modifiers: readonly ModifierNode[];
}

export interface Artboard {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly showGrid: boolean;
  readonly gridSize: number;
  readonly snapToGrid: boolean;
  readonly layers: readonly ProceduralLayer[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GraphiteWorkspace {
  readonly schemaVersion: 1;
  readonly activeArtboardId: string;
  readonly artboards: readonly Artboard[];
}

export interface BoundingBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface EvaluatedStyle {
  readonly fill: string;
  readonly fillOpacity: number;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
  readonly strokeDasharray: string;
  readonly lineCap: 'butt' | 'round' | 'square';
}

export interface EvaluatedFilterDef {
  readonly id: string;
  readonly blur: number;
  readonly shadowX: number;
  readonly shadowY: number;
  readonly shadowBlur: number;
  readonly shadowColor: string;
  readonly shadowOpacity: number;
}

export type EvaluatedPrimitive =
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly closed: boolean;
      readonly vertices: readonly Point2D[];
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly content: string;
      readonly fontSize: number;
      readonly fontWeight: number;
      readonly letterSpacing: number;
      readonly fontFamily: string;
      readonly align: 'start' | 'middle' | 'end';
    };

export interface EvaluatedInstance {
  readonly key: string;
  readonly primitive: EvaluatedPrimitive;
  readonly matrix: readonly [number, number, number, number, number, number];
  readonly style: EvaluatedStyle;
  readonly filterId: string | null;
  readonly bounds: BoundingBox;
}

export interface EvaluatedLayer {
  readonly layerId: string;
  readonly name: string;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly opacity: number;
  readonly blendMode: BlendMode;
  readonly instances: readonly EvaluatedInstance[];
  readonly bounds: BoundingBox | null;
}

export interface EvaluatedArtboard {
  readonly artboard: Artboard;
  readonly layers: readonly EvaluatedLayer[];
  readonly defs: readonly EvaluatedFilterDef[];
  readonly totalInstances: number;
  readonly totalNodes: number;
}
