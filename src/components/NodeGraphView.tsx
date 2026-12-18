import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Artboard,
  ModifierNode,
  ModifierType,
  ProceduralLayer,
  ShapeNode,
} from '../core/types';

interface NodeGraphViewProps {
  readonly artboard: Artboard;
  readonly selectedLayer: ProceduralLayer | null;
  readonly evaluatedInstanceCount: number;
  readonly onSelectLayer: (layerId: string) => void;
  readonly onUpdateShape: (layerId: string, nextShape: ShapeNode) => void;
  readonly onUpdateModifier: (
    layerId: string,
    modifierId: string,
    nextMod: ModifierNode,
  ) => void;
  readonly onAddModifier: (layerId: string, type: ModifierType) => void;
  readonly onRemoveModifier: (layerId: string, modifierId: string) => void;
  readonly onMoveModifier: (
    layerId: string,
    modifierId: string,
    direction: -1 | 1,
  ) => void;
}

const MODIFIER_META: Record<
  ModifierType,
  { readonly label: string; readonly color: string; readonly portLabel: string }
> = {
  transform: { label: 'Transform', color: '#e4bb72', portLabel: 'Affine' },
  radial_array: { label: 'Radial Array', color: '#65bbe5', portLabel: 'Instances' },
  grid_repeat: { label: 'Grid Repeat', color: '#65bbe5', portLabel: 'Grid' },
  mirror: { label: 'Mirror Symmetry', color: '#68c587', portLabel: 'Reflect' },
  style: { label: 'Fill & Stroke', color: '#ce6ea7', portLabel: 'Style' },
  shadow_blur: { label: 'Shadow & Blur', color: '#af81eb', portLabel: 'Filter' },
  perturb: { label: 'Wave / Jitter', color: '#2dd4bf', portLabel: 'Deform' },
};

const QUICK_MODIFIERS: readonly ModifierType[] = [
  'transform',
  'radial_array',
  'grid_repeat',
  'mirror',
  'style',
  'shadow_blur',
  'perturb',
];

const NoodleConnector: React.FC<{ readonly fromColor: string; readonly toColor: string }> = ({
  fromColor,
  toColor,
}) => (
  <svg width="46" height="44" viewBox="0 0 46 44" className="shrink-0 overflow-visible" aria-hidden="true">
    <defs>
      <linearGradient id={`noodle-${fromColor.slice(1)}-${toColor.slice(1)}`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor={fromColor} />
        <stop offset="100%" stopColor={toColor} />
      </linearGradient>
    </defs>
    <path
      d="M 2 22 C 18 22, 28 22, 44 22"
      fill="none"
      stroke={`url(#noodle-${fromColor.slice(1)}-${toColor.slice(1)})`}
      strokeWidth="2.75"
      strokeLinecap="round"
    />
    <circle cx="3" cy="22" r="4" fill={fromColor} />
    <circle cx="43" cy="22" r="4" fill={toColor} />
  </svg>
);

const SliderRow: React.FC<{
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly unit?: string;
  readonly onChange: (val: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <label className="flex flex-col gap-1 text-[11px]">
    <div className="flex items-center justify-between text-[var(--gr-text-muted)]">
      <span>{label}</span>
      <span className="font-mono text-[var(--gr-text)]">
        {Math.round(value * 100) / 100}
        {unit}
      </span>
    </div>
    <input
      type="range"
      className="gr-slider w-full h-1.5"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </label>
);

export const NodeGraphView: React.FC<NodeGraphViewProps> = ({
  artboard,
  selectedLayer,
  evaluatedInstanceCount,
  onSelectLayer,
  onUpdateShape,
  onUpdateModifier,
  onAddModifier,
  onRemoveModifier,
  onMoveModifier,
}) => {
  return (
    <div
      data-testid="gr-node-graph-panel"
      className="flex flex-col h-full w-full bg-[var(--gr-bg-canvas)] border-t border-[var(--gr-border)] overflow-hidden"
    >
      {/* Node Graph Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[var(--gr-bg-studio)] border-b border-[var(--gr-border)]">
        <div className="flex items-center gap-2 overflow-x-auto gr-scroll">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-accent-vector)] shrink-0">
            Node Graph
          </span>
          <span className="text-[var(--gr-border-strong)]">/</span>
          <div className="flex items-center gap-1">
            {artboard.layers.map((layer) => (
              <button
                key={layer.id}
                type="button"
                onClick={() => onSelectLayer(layer.id)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors shrink-0 ${
                  selectedLayer?.id === layer.id
                    ? 'bg-[var(--gr-accent-vector)]/20 text-[var(--gr-accent-vector)] border border-[var(--gr-accent-vector)]/50'
                    : 'text-[var(--gr-text-muted)] hover:text-[var(--gr-text)] hover:bg-[var(--gr-bg-elevated)] border border-transparent'
                }`}
              >
                {layer.name}
              </button>
            ))}
          </div>
        </div>

        {selectedLayer && (
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-[11px] text-[var(--gr-text-dim)] mr-1">+ Node:</span>
            {QUICK_MODIFIERS.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => onAddModifier(selectedLayer.id, type)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text)] transition-colors"
                title={`Add ${MODIFIER_META[type].label} modifier node`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: MODIFIER_META[type].color }}
                />
                <span>{MODIFIER_META[type].label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Node Canvas */}
      {!selectedLayer ? (
        <div className="flex-1 gr-dot-grid flex items-center justify-center text-xs text-[var(--gr-text-muted)]">
          Select a layer in the viewport or inspector to edit its procedural node graph.
        </div>
      ) : (
        <div className="flex-1 gr-dot-grid overflow-auto gr-scroll p-5">
          <div className="inline-flex items-center min-w-max py-2">
            {/* 1. Source Shape Generator Node */}
            <div className="w-[232px] rounded-lg bg-[var(--gr-bg-panel)] border border-[var(--gr-border-strong)] shadow-lg overflow-hidden shrink-0">
              <div
                className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--gr-border)]"
                style={{ backgroundColor: 'rgba(101, 187, 229, 0.14)' }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#65bbe5]" />
                  <span className="text-xs font-semibold text-[var(--gr-text)]">
                    Shape · {selectedLayer.shape.kind.toUpperCase()}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-[var(--gr-accent-vector)]">
                  SOURCE
                </span>
              </div>
              <div className="p-3 space-y-2.5">
                {selectedLayer.shape.kind === 'rect' && (
                  <>
                    <SliderRow
                      label="Width"
                      value={selectedLayer.shape.width}
                      min={10}
                      max={640}
                      onChange={(width) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, width } as ShapeNode)
                      }
                    />
                    <SliderRow
                      label="Height"
                      value={selectedLayer.shape.height}
                      min={10}
                      max={480}
                      onChange={(height) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, height } as ShapeNode)
                      }
                    />
                    <SliderRow
                      label="Corner Radius"
                      value={selectedLayer.shape.rx}
                      min={0}
                      max={120}
                      onChange={(rx) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, rx } as ShapeNode)
                      }
                    />
                  </>
                )}
                {selectedLayer.shape.kind === 'ellipse' && (
                  <>
                    <SliderRow
                      label="Radius X"
                      value={selectedLayer.shape.rx}
                      min={4}
                      max={340}
                      onChange={(rx) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, rx } as ShapeNode)
                      }
                    />
                    <SliderRow
                      label="Radius Y"
                      value={selectedLayer.shape.ry}
                      min={4}
                      max={340}
                      onChange={(ry) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, ry } as ShapeNode)
                      }
                    />
                  </>
                )}
                {selectedLayer.shape.kind === 'polygon' && (
                  <>
                    <SliderRow
                      label="Sides"
                      value={selectedLayer.shape.sides}
                      min={3}
                      max={24}
                      onChange={(sides) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, sides } as ShapeNode)
                      }
                    />
                    <SliderRow
                      label="Outer Radius"
                      value={selectedLayer.shape.radius}
                      min={8}
                      max={300}
                      onChange={(radius) =>
                        onUpdateShape(selectedLayer.id, { ...selectedLayer.shape, radius } as ShapeNode)
                      }
                    />
                    {selectedLayer.shape.isStar && (
                      <SliderRow
                        label="Inner Radius"
                        value={selectedLayer.shape.innerRadius}
                        min={4}
                        max={260}
                        onChange={(innerRadius) =>
                          onUpdateShape(selectedLayer.id, {
                            ...selectedLayer.shape,
                            innerRadius,
                          } as ShapeNode)
                        }
                      />
                    )}
                    <label className="flex items-center justify-between text-[11px] text-[var(--gr-text-muted)] pt-0.5">
                      <span>Star Geometry</span>
                      <input
                        type="checkbox"
                        checked={selectedLayer.shape.isStar}
                        onChange={(e) =>
                          onUpdateShape(selectedLayer.id, {
                            ...selectedLayer.shape,
                            isStar: e.target.checked,
                          } as ShapeNode)
                        }
                      />
                    </label>
                  </>
                )}
                {selectedLayer.shape.kind === 'path' && (
                  <div className="space-y-2 text-[11px] text-[var(--gr-text-muted)]">
                    <div className="flex justify-between">
                      <span>Control Anchors</span>
                      <span className="font-mono text-[var(--gr-text)]">
                        {selectedLayer.shape.points.length}
                      </span>
                    </div>
                    <label className="flex items-center justify-between">
                      <span>Closed Curve</span>
                      <input
                        type="checkbox"
                        checked={selectedLayer.shape.closed}
                        onChange={(e) =>
                          onUpdateShape(selectedLayer.id, {
                            ...selectedLayer.shape,
                            closed: e.target.checked,
                          } as ShapeNode)
                        }
                      />
                    </label>
                  </div>
                )}
                {selectedLayer.shape.kind === 'text' && (
                  <>
                    <input
                      type="text"
                      value={selectedLayer.shape.content}
                      onChange={(e) =>
                        onUpdateShape(selectedLayer.id, {
                          ...selectedLayer.shape,
                          content: e.target.value,
                        } as ShapeNode)
                      }
                      className="w-full px-2 py-1 rounded text-xs bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)]"
                    />
                    <SliderRow
                      label="Font Size"
                      value={selectedLayer.shape.fontSize}
                      min={10}
                      max={96}
                      unit="px"
                      onChange={(fontSize) =>
                        onUpdateShape(selectedLayer.id, {
                          ...selectedLayer.shape,
                          fontSize,
                        } as ShapeNode)
                      }
                    />
                  </>
                )}
              </div>
            </div>

            {/* 2. Modifier Pipeline Nodes */}
            {selectedLayer.modifiers.map((mod, idx) => {
              const meta = MODIFIER_META[mod.type];
              const prevColor =
                idx === 0
                  ? '#65bbe5'
                  : MODIFIER_META[selectedLayer.modifiers[idx - 1]!.type].color;

              return (
                <React.Fragment key={mod.id}>
                  <NoodleConnector fromColor={prevColor} toColor={meta.color} />
                  <div
                    className={`w-[248px] rounded-lg bg-[var(--gr-bg-panel)] border shadow-lg overflow-hidden shrink-0 transition-opacity ${
                      mod.enabled
                        ? 'border-[var(--gr-border-strong)] opacity-100'
                        : 'border-[var(--gr-border)] opacity-55'
                    }`}
                  >
                    <div
                      className="flex items-center justify-between px-2.5 py-1.5 border-b border-[var(--gr-border)]"
                      style={{ backgroundColor: `${meta.color}22` }}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="text-xs font-semibold truncate text-[var(--gr-text)]">
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onMoveModifier(selectedLayer.id, mod.id, -1)}
                          disabled={idx === 0}
                          className="p-0.5 rounded hover:bg-[var(--gr-bg-elevated)] disabled:opacity-30 text-[var(--gr-text-muted)]"
                          title="Move node earlier"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveModifier(selectedLayer.id, mod.id, 1)}
                          disabled={idx === selectedLayer.modifiers.length - 1}
                          className="p-0.5 rounded hover:bg-[var(--gr-bg-elevated)] disabled:opacity-30 text-[var(--gr-text-muted)]"
                          title="Move node later"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateModifier(selectedLayer.id, mod.id, {
                              ...mod,
                              enabled: !mod.enabled,
                            })
                          }
                          className="p-0.5 rounded hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)]"
                          title={mod.enabled ? 'Bypass node' : 'Enable node'}
                        >
                          {mod.enabled ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveModifier(selectedLayer.id, mod.id)}
                          className="p-0.5 rounded hover:bg-[var(--gr-danger)]/20 text-[var(--gr-text-muted)] hover:text-[var(--gr-danger)]"
                          title="Delete node"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="p-3 space-y-2">
                      {mod.type === 'transform' && (
                        <>
                          <SliderRow
                            label="Translate X"
                            value={mod.tx}
                            min={-300}
                            max={300}
                            onChange={(tx) => onUpdateModifier(selectedLayer.id, mod.id, { ...mod, tx })}
                          />
                          <SliderRow
                            label="Translate Y"
                            value={mod.ty}
                            min={-300}
                            max={300}
                            onChange={(ty) => onUpdateModifier(selectedLayer.id, mod.id, { ...mod, ty })}
                          />
                          <SliderRow
                            label="Rotate"
                            value={mod.rotation}
                            min={-180}
                            max={180}
                            unit="°"
                            onChange={(rotation) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, rotation })
                            }
                          />
                          <SliderRow
                            label="Scale"
                            value={mod.scaleX}
                            min={0.2}
                            max={3}
                            step={0.05}
                            unit="×"
                            onChange={(scale) =>
                              onUpdateModifier(selectedLayer.id, mod.id, {
                                ...mod,
                                scaleX: scale,
                                scaleY: scale,
                              })
                            }
                          />
                        </>
                      )}

                      {mod.type === 'radial_array' && (
                        <>
                          <SliderRow
                            label="Copies"
                            value={mod.count}
                            min={2}
                            max={36}
                            onChange={(count) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, count })
                            }
                          />
                          <SliderRow
                            label="Orbit Radius"
                            value={mod.radius}
                            min={0}
                            max={280}
                            onChange={(radius) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, radius })
                            }
                          />
                          <SliderRow
                            label="Arc End"
                            value={mod.endAngle}
                            min={30}
                            max={360}
                            unit="°"
                            onChange={(endAngle) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, endAngle })
                            }
                          />
                          <label className="flex items-center justify-between text-[11px] text-[var(--gr-text-muted)]">
                            <span>Align Tangent</span>
                            <input
                              type="checkbox"
                              checked={mod.rotateItems}
                              onChange={(e) =>
                                onUpdateModifier(selectedLayer.id, mod.id, {
                                  ...mod,
                                  rotateItems: e.target.checked,
                                })
                              }
                            />
                          </label>
                        </>
                      )}

                      {mod.type === 'grid_repeat' && (
                        <>
                          <SliderRow
                            label="Columns"
                            value={mod.columns}
                            min={1}
                            max={12}
                            onChange={(columns) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, columns })
                            }
                          />
                          <SliderRow
                            label="Rows"
                            value={mod.rows}
                            min={1}
                            max={12}
                            onChange={(rows) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, rows })
                            }
                          />
                          <SliderRow
                            label="Spacing X"
                            value={mod.spacingX}
                            min={12}
                            max={180}
                            onChange={(spacingX) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, spacingX })
                            }
                          />
                          <SliderRow
                            label="Spacing Y"
                            value={mod.spacingY}
                            min={12}
                            max={180}
                            onChange={(spacingY) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, spacingY })
                            }
                          />
                        </>
                      )}

                      {mod.type === 'mirror' && (
                        <>
                          <label className="flex items-center justify-between text-[11px] text-[var(--gr-text-muted)]">
                            <span>Symmetry Axis</span>
                            <select
                              value={mod.axis}
                              onChange={(e) =>
                                onUpdateModifier(selectedLayer.id, mod.id, {
                                  ...mod,
                                  axis: e.target.value as 'horizontal' | 'vertical' | 'both',
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)]"
                            >
                              <option value="horizontal">Horizontal (X)</option>
                              <option value="vertical">Vertical (Y)</option>
                              <option value="both">4-Way (XY)</option>
                            </select>
                          </label>
                          <SliderRow
                            label="Pivot X"
                            value={mod.centerX}
                            min={0}
                            max={artboard.width}
                            onChange={(centerX) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, centerX })
                            }
                          />
                          <label className="flex items-center justify-between text-[11px] text-[var(--gr-text-muted)]">
                            <span>Keep Original</span>
                            <input
                              type="checkbox"
                              checked={mod.keepOriginal}
                              onChange={(e) =>
                                onUpdateModifier(selectedLayer.id, mod.id, {
                                  ...mod,
                                  keepOriginal: e.target.checked,
                                })
                              }
                            />
                          </label>
                        </>
                      )}

                      {mod.type === 'style' && (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[var(--gr-text-muted)]">Fill</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                className="gr-swatch"
                                value={mod.fill === 'none' ? '#65bbe5' : mod.fill}
                                onChange={(e) =>
                                  onUpdateModifier(selectedLayer.id, mod.id, {
                                    ...mod,
                                    fill: e.target.value,
                                  })
                                }
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateModifier(selectedLayer.id, mod.id, {
                                    ...mod,
                                    fill: mod.fill === 'none' ? '#65bbe5' : 'none',
                                  })
                                }
                                className="px-1.5 py-0.5 rounded text-[10px] border border-[var(--gr-border)] text-[var(--gr-text-muted)]"
                              >
                                {mod.fill === 'none' ? 'Enable' : 'None'}
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[var(--gr-text-muted)]">Stroke</span>
                            <input
                              type="color"
                              className="gr-swatch"
                              value={mod.stroke === 'none' ? '#e6f6ff' : mod.stroke}
                              onChange={(e) =>
                                onUpdateModifier(selectedLayer.id, mod.id, {
                                  ...mod,
                                  stroke: e.target.value,
                                })
                              }
                            />
                          </div>
                          <SliderRow
                            label="Stroke Width"
                            value={mod.strokeWidth}
                            min={0}
                            max={16}
                            step={0.5}
                            unit="px"
                            onChange={(strokeWidth) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, strokeWidth })
                            }
                          />
                        </>
                      )}

                      {mod.type === 'shadow_blur' && (
                        <>
                          <SliderRow
                            label="Gaussian Blur"
                            value={mod.blur}
                            min={0}
                            max={16}
                            step={0.5}
                            onChange={(blur) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, blur })
                            }
                          />
                          <SliderRow
                            label="Glow / Shadow Blur"
                            value={mod.shadowBlur}
                            min={0}
                            max={28}
                            onChange={(shadowBlur) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, shadowBlur })
                            }
                          />
                          <SliderRow
                            label="Shadow Opacity"
                            value={mod.shadowOpacity}
                            min={0}
                            max={1}
                            step={0.05}
                            onChange={(shadowOpacity) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, shadowOpacity })
                            }
                          />
                        </>
                      )}

                      {mod.type === 'perturb' && (
                        <>
                          <label className="flex items-center justify-between text-[11px] text-[var(--gr-text-muted)]">
                            <span>Mode</span>
                            <select
                              value={mod.mode}
                              onChange={(e) =>
                                onUpdateModifier(selectedLayer.id, mod.id, {
                                  ...mod,
                                  mode: e.target.value as 'wave' | 'jitter',
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)]"
                            >
                              <option value="wave">Harmonic Wave</option>
                              <option value="jitter">Seeded Jitter</option>
                            </select>
                          </label>
                          <SliderRow
                            label="Amplitude"
                            value={mod.amplitude}
                            min={0}
                            max={36}
                            step={0.5}
                            onChange={(amplitude) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, amplitude })
                            }
                          />
                          <SliderRow
                            label="Frequency"
                            value={mod.frequency}
                            min={1}
                            max={20}
                            step={0.5}
                            onChange={(frequency) =>
                              onUpdateModifier(selectedLayer.id, mod.id, { ...mod, frequency })
                            }
                          />
                        </>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {/* 3. Terminal Output Node */}
            <NoodleConnector
              fromColor={
                selectedLayer.modifiers.length > 0
                  ? MODIFIER_META[selectedLayer.modifiers[selectedLayer.modifiers.length - 1]!.type]
                      .color
                  : '#65bbe5'
              }
              toColor="#fbf9eb"
            />
            <div className="w-[180px] rounded-lg bg-[var(--gr-bg-panel)] border border-[var(--gr-border-strong)] shadow-lg overflow-hidden shrink-0">
              <div
                className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--gr-border)]"
                style={{ backgroundColor: 'rgba(251, 249, 235, 0.1)' }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#fbf9eb]" />
                  <span className="text-xs font-semibold text-[var(--gr-text)]">Output</span>
                </div>
                <span className="text-[10px] font-mono text-[var(--gr-text-muted)]">SVG</span>
              </div>
              <div className="p-3 space-y-1.5 text-[11px] font-mono">
                <div className="flex justify-between text-[var(--gr-text-muted)]">
                  <span>Layer</span>
                  <span className="text-[var(--gr-text)] truncate max-w-[96px]">
                    {selectedLayer.name}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--gr-text-muted)]">
                  <span>Instances</span>
                  <span className="text-[var(--gr-accent-graphic)]">{evaluatedInstanceCount}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onAddModifier(selectedLayer.id, 'radial_array')}
                  className="mt-2 w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[11px] font-sans font-medium bg-[var(--gr-bg-elevated)] hover:bg-[var(--gr-accent-vector)]/20 text-[var(--gr-accent-vector)] border border-[var(--gr-border)]"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Modifier</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
