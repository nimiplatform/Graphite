import React, { useRef, useState } from 'react';
import {
  matrixToSvgTransform,
  scaleShapeNode,
  translateShapeNode,
} from '../core/graph';
import type {
  Artboard,
  EvaluatedArtboard,
  ProceduralLayer,
  ShapeNode,
  ToolId,
} from '../core/types';

interface ViewportCanvasProps {
  readonly evaluated: EvaluatedArtboard;
  readonly activeTool: ToolId;
  readonly selectedLayerId: string | null;
  readonly zoom: number;
  readonly pan: { readonly x: number; readonly y: number };
  readonly onPanChange: (next: { readonly x: number; readonly y: number }) => void;
  readonly onZoomChange: (nextZoom: number) => void;
  readonly onSelectLayer: (layerId: string | null) => void;
  readonly onCreateLayerAt: (kind: ShapeNode['kind'], x: number, y: number) => void;
  readonly onLiveLayerTransform: (layerId: string, nextShape: ShapeNode, commit: boolean) => void;
}

type DragSession =
  | {
      readonly mode: 'pan';
      readonly startClientX: number;
      readonly startClientY: number;
      readonly origPanX: number;
      readonly origPanY: number;
    }
  | {
      readonly mode: 'move';
      readonly layerId: string;
      readonly startArtX: number;
      readonly startArtY: number;
      readonly origShape: ShapeNode;
      readonly moved: boolean;
    }
  | {
      readonly mode: 'scale';
      readonly layerId: string;
      readonly centerX: number;
      readonly centerY: number;
      readonly startDist: number;
      readonly origShape: ShapeNode;
      readonly moved: boolean;
    };

function snapValue(val: number, artboard: Artboard): number {
  if (!artboard.snapToGrid || artboard.gridSize <= 1) return val;
  return Math.round(val / artboard.gridSize) * artboard.gridSize;
}

export const ViewportCanvas: React.FC<ViewportCanvasProps> = ({
  evaluated,
  activeTool,
  selectedLayerId,
  zoom,
  pan,
  onPanChange,
  onZoomChange,
  onSelectLayer,
  onCreateLayerAt,
  onLiveLayerTransform,
}) => {
  const { artboard } = evaluated;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);

  const clientToArtboard = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: artboard.width / 2, y: artboard.height / 2 };
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: artboard.width / 2, y: artboard.height / 2 };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * artboard.width,
      y: ((clientY - rect.top) / rect.height) * artboard.height,
    };
  };

  const findLayer = (id: string): ProceduralLayer | undefined =>
    artboard.layers.find((l) => l.id === id);

  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool === 'pan' || e.button === 1) {
      e.preventDefault();
      setDrag({
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      });
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'pan' || e.button === 1) return;
    const pt = clientToArtboard(e.clientX, e.clientY);
    const sx = snapValue(pt.x, artboard);
    const sy = snapValue(pt.y, artboard);

    if (
      activeTool === 'rect' ||
      activeTool === 'ellipse' ||
      activeTool === 'polygon' ||
      activeTool === 'path' ||
      activeTool === 'text'
    ) {
      e.stopPropagation();
      onCreateLayerAt(activeTool, sx, sy);
      return;
    }

    if (activeTool === 'select' && e.target === e.currentTarget) {
      onSelectLayer(null);
    }
  };

  const handleLayerPointerDown = (
    e: React.PointerEvent<SVGGElement>,
    layerId: string,
  ) => {
    if (activeTool !== 'select') return;
    e.stopPropagation();
    onSelectLayer(layerId);
    const layer = findLayer(layerId);
    if (!layer || layer.locked) return;
    const pt = clientToArtboard(e.clientX, e.clientY);
    setDrag({
      mode: 'move',
      layerId,
      startArtX: pt.x,
      startArtY: pt.y,
      origShape: layer.shape,
      moved: false,
    });
  };

  const handleScaleHandlePointerDown = (
    e: React.PointerEvent<SVGRectElement>,
    layerId: string,
    centerX: number,
    centerY: number,
  ) => {
    e.stopPropagation();
    const layer = findLayer(layerId);
    if (!layer || layer.locked) return;
    const pt = clientToArtboard(e.clientX, e.clientY);
    const startDist = Math.max(8, Math.hypot(pt.x - centerX, pt.y - centerY));
    setDrag({
      mode: 'scale',
      layerId,
      centerX,
      centerY,
      startDist,
      origShape: layer.shape,
      moved: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = clientToArtboard(e.clientX, e.clientY);
    setCursorCoords({ x: Math.round(pt.x), y: Math.round(pt.y) });

    if (!drag) return;
    if (drag.mode === 'pan') {
      onPanChange({
        x: drag.origPanX + (e.clientX - drag.startClientX),
        y: drag.origPanY + (e.clientY - drag.startClientY),
      });
      return;
    }
    if (drag.mode === 'move') {
      let dx = pt.x - drag.startArtX;
      let dy = pt.y - drag.startArtY;
      if (artboard.snapToGrid && artboard.gridSize > 1) {
        dx = Math.round(dx / artboard.gridSize) * artboard.gridSize;
        dy = Math.round(dy / artboard.gridSize) * artboard.gridSize;
      }
      const nextShape = translateShapeNode(drag.origShape, dx, dy);
      if (!drag.moved && (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)) {
        setDrag({ ...drag, moved: true });
      }
      onLiveLayerTransform(drag.layerId, nextShape, false);
      return;
    }
    if (drag.mode === 'scale') {
      const dist = Math.max(6, Math.hypot(pt.x - drag.centerX, pt.y - drag.centerY));
      const factor = dist / drag.startDist;
      const nextShape = scaleShapeNode(drag.origShape, factor);
      if (!drag.moved) {
        setDrag({ ...drag, moved: true });
      }
      onLiveLayerTransform(drag.layerId, nextShape, false);
    }
  };

  const handlePointerUp = () => {
    if (!drag) return;
    if ((drag.mode === 'move' || drag.mode === 'scale') && drag.moved) {
      const current = findLayer(drag.layerId);
      if (current) {
        onLiveLayerTransform(drag.layerId, current.shape, true);
      }
    }
    setDrag(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      onZoomChange(Math.min(3, Math.max(0.25, Math.round(zoom * factor * 100) / 100)));
    }
  };

  const selectedEvaluated = evaluated.layers.find((l) => l.layerId === selectedLayerId) ?? null;
  const cursorClass =
    activeTool === 'pan'
      ? drag?.mode === 'pan'
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : activeTool === 'select'
        ? 'cursor-default'
        : 'cursor-crosshair';

  return (
    <div
      className={`relative flex-1 overflow-hidden gr-dot-grid select-none ${cursorClass}`}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
    >
      <div className="w-full h-full flex items-center justify-center p-4">
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: drag ? 'none' : 'transform 120ms ease-out',
          }}
          className="relative shadow-[0_18px_56px_rgba(0,0,0,0.55)] ring-1 ring-[var(--gr-border-strong)] rounded-[3px]"
        >
          {/* Artboard Title Tag */}
          <div className="absolute -top-6 left-0 flex items-center gap-2 text-[11px] font-mono text-[var(--gr-text-muted)]">
            <span className="font-semibold text-[var(--gr-accent-vector)]">{artboard.name}</span>
            <span>
              {artboard.width} × {artboard.height}
            </span>
          </div>

          <svg
            ref={svgRef}
            data-testid="gr-canvas-svg"
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${artboard.width} ${artboard.height}`}
            width={artboard.width}
            height={artboard.height}
            className="block max-w-[78vw] max-h-[68vh] w-auto h-auto rounded-[2px]"
            onPointerDown={handleSvgPointerDown}
          >
            <defs>
              {artboard.showGrid && (
                <pattern
                  id="gr-artboard-grid"
                  width={artboard.gridSize}
                  height={artboard.gridSize}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${artboard.gridSize} 0 L 0 0 0 ${artboard.gridSize}`}
                    fill="none"
                    stroke="rgba(101, 187, 229, 0.14)"
                    strokeWidth="0.75"
                  />
                </pattern>
              )}
              {evaluated.defs.map((def) => (
                <filter
                  key={def.id}
                  id={def.id}
                  x="-40%"
                  y="-40%"
                  width="180%"
                  height="180%"
                >
                  {def.blur > 0.05 && (
                    <feGaussianBlur
                      in="SourceGraphic"
                      stdDeviation={def.blur}
                      result="blurred"
                    />
                  )}
                  {def.shadowOpacity > 0.01 &&
                    (def.shadowBlur > 0 || def.shadowX !== 0 || def.shadowY !== 0) && (
                      <feDropShadow
                        dx={def.shadowX}
                        dy={def.shadowY}
                        stdDeviation={def.shadowBlur}
                        floodColor={def.shadowColor}
                        floodOpacity={def.shadowOpacity}
                      />
                    )}
                </filter>
              ))}
            </defs>

            {/* Artboard Background */}
            <rect
              x={0}
              y={0}
              width={artboard.width}
              height={artboard.height}
              fill={artboard.background}
              onPointerDown={() => {
                if (activeTool === 'select') onSelectLayer(null);
              }}
            />

            {artboard.showGrid && (
              <rect
                x={0}
                y={0}
                width={artboard.width}
                height={artboard.height}
                fill="url(#gr-artboard-grid)"
                pointerEvents="none"
              />
            )}

            {/* Evaluated Procedural Layers */}
            {evaluated.layers.map((layer) => {
              if (!layer.visible) return null;
              return (
                <g
                  key={layer.layerId}
                  data-layer-id={layer.layerId}
                  opacity={layer.opacity}
                  style={
                    layer.blendMode !== 'normal'
                      ? { mixBlendMode: layer.blendMode }
                      : undefined
                  }
                  onPointerDown={(e) => handleLayerPointerDown(e, layer.layerId)}
                  className={
                    activeTool === 'select' && !layer.locked ? 'cursor-move' : undefined
                  }
                >
                  {layer.instances.map((inst) => {
                    const transform = matrixToSvgTransform(inst.matrix) || undefined;
                    const filter = inst.filterId ? `url(#${inst.filterId})` : undefined;
                    const fill = inst.style.fill;
                    const stroke =
                      inst.style.strokeWidth > 0 ? inst.style.stroke : 'none';
                    if (inst.primitive.kind === 'path') {
                      return (
                        <path
                          key={inst.key}
                          d={inst.primitive.d}
                          fill={fill}
                          fillOpacity={inst.style.fillOpacity}
                          stroke={stroke}
                          strokeWidth={inst.style.strokeWidth}
                          strokeOpacity={inst.style.strokeOpacity}
                          strokeDasharray={inst.style.strokeDasharray || undefined}
                          strokeLinecap={inst.style.lineCap}
                          strokeLinejoin="round"
                          transform={transform}
                          filter={filter}
                        />
                      );
                    }
                    return (
                      <text
                        key={inst.key}
                        x={inst.primitive.x}
                        y={inst.primitive.y}
                        fontSize={inst.primitive.fontSize}
                        fontWeight={inst.primitive.fontWeight}
                        letterSpacing={inst.primitive.letterSpacing}
                        fontFamily={inst.primitive.fontFamily}
                        textAnchor={inst.primitive.align}
                        fill={fill}
                        fillOpacity={inst.style.fillOpacity}
                        stroke={stroke}
                        strokeWidth={inst.style.strokeWidth}
                        strokeOpacity={inst.style.strokeOpacity}
                        transform={transform}
                        filter={filter}
                      >
                        {inst.primitive.content}
                      </text>
                    );
                  })}
                </g>
              );
            })}

            {/* Selection Bounding Overlay + Corner Scale Handles */}
            {selectedEvaluated && selectedEvaluated.visible && selectedEvaluated.bounds && (
              <g pointerEvents="none">
                <rect
                  x={selectedEvaluated.bounds.x - 4}
                  y={selectedEvaluated.bounds.y - 4}
                  width={Math.max(8, selectedEvaluated.bounds.width + 8)}
                  height={Math.max(8, selectedEvaluated.bounds.height + 8)}
                  fill="none"
                  stroke="#00a8ff"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
                {!selectedEvaluated.locked &&
                  [
                    [selectedEvaluated.bounds.x - 4, selectedEvaluated.bounds.y - 4],
                    [
                      selectedEvaluated.bounds.x + selectedEvaluated.bounds.width + 4,
                      selectedEvaluated.bounds.y - 4,
                    ],
                    [
                      selectedEvaluated.bounds.x - 4,
                      selectedEvaluated.bounds.y + selectedEvaluated.bounds.height + 4,
                    ],
                    [
                      selectedEvaluated.bounds.x + selectedEvaluated.bounds.width + 4,
                      selectedEvaluated.bounds.y + selectedEvaluated.bounds.height + 4,
                    ],
                  ].map(([hx, hy], idx) => (
                    <rect
                      key={idx}
                      x={hx! - 4.5}
                      y={hy! - 4.5}
                      width={9}
                      height={9}
                      rx={1.5}
                      fill="#222222"
                      stroke="#65bbe5"
                      strokeWidth={1.75}
                      pointerEvents="all"
                      className="cursor-nwse-resize"
                      onPointerDown={(e) =>
                        handleScaleHandlePointerDown(
                          e,
                          selectedEvaluated.layerId,
                          selectedEvaluated.bounds!.x +
                            selectedEvaluated.bounds!.width / 2,
                          selectedEvaluated.bounds!.y +
                            selectedEvaluated.bounds!.height / 2,
                        )
                      }
                    />
                  ))}
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Subtle Bottom Viewport Telemetry HUD */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-[var(--gr-text-muted)]">
        <div className="flex items-center gap-3 px-2.5 py-1 rounded bg-[var(--gr-bg-panel)]/90 border border-[var(--gr-border)] backdrop-blur-xs">
          <span>
            Tool: <strong className="text-[var(--gr-accent-vector)] uppercase">{activeTool}</strong>
          </span>
          <span>
            Nodes: <strong className="text-[var(--gr-text)]">{evaluated.totalNodes}</strong>
          </span>
          <span>
            Instances: <strong className="text-[var(--gr-accent-graphic)]">{evaluated.totalInstances}</strong>
          </span>
        </div>
        <div className="flex items-center gap-3 px-2.5 py-1 rounded bg-[var(--gr-bg-panel)]/90 border border-[var(--gr-border)] backdrop-blur-xs">
          <span>
            {cursorCoords ? `X ${cursorCoords.x}  Y ${cursorCoords.y}` : 'X —  Y —'}
          </span>
          <span>{Math.round(zoom * 100)}%</span>
        </div>
      </div>
    </div>
  );
};
