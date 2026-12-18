import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  Artboard,
  BlendMode,
  ModifierNode,
  ModifierType,
  ProceduralLayer,
  ShapeNode,
} from '../core/types';

interface InspectorPanelProps {
  readonly artboard: Artboard;
  readonly selectedLayer: ProceduralLayer | null;
  readonly onSelectLayer: (layerId: string) => void;
  readonly onUpdateArtboard: (patch: Partial<Artboard>) => void;
  readonly onUpdateLayer: (layerId: string, patch: Partial<ProceduralLayer>) => void;
  readonly onDuplicateLayer: (layerId: string) => void;
  readonly onDeleteLayer: (layerId: string) => void;
  readonly onReorderLayer: (layerId: string, direction: -1 | 1) => void;
  readonly onUpdateShape: (layerId: string, nextShape: ShapeNode) => void;
  readonly onAddModifier: (layerId: string, type: ModifierType) => void;
  readonly onUpdateModifier: (
    layerId: string,
    modifierId: string,
    nextMod: ModifierNode,
  ) => void;
  readonly onRemoveModifier: (layerId: string, modifierId: string) => void;
}

const BLEND_MODES: readonly BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'lighten',
  'darken',
];

const MODIFIER_ADD_OPTIONS: ReadonlyArray<{
  readonly type: ModifierType;
  readonly label: string;
}> = [
  { type: 'transform', label: 'Transform' },
  { type: 'radial_array', label: 'Radial Array' },
  { type: 'grid_repeat', label: 'Grid Repeat' },
  { type: 'mirror', label: 'Mirror' },
  { type: 'style', label: 'Fill & Stroke' },
  { type: 'shadow_blur', label: 'Shadow / Blur' },
  { type: 'perturb', label: 'Wave / Jitter' },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  artboard,
  selectedLayer,
  onSelectLayer,
  onUpdateArtboard,
  onUpdateLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onReorderLayer,
  onUpdateShape,
  onAddModifier,
  onUpdateModifier,
  onRemoveModifier,
}) => {
  const activeStyleModifier = selectedLayer?.modifiers.find(
    (m): m is Extract<ModifierNode, { type: 'style' }> => m.type === 'style',
  );

  return (
    <aside className="w-[300px] shrink-0 h-full bg-[var(--gr-bg-panel)] border-l border-[var(--gr-border)] flex flex-col overflow-hidden">
      {/* Layer Stack Section */}
      <div className="flex flex-col border-b border-[var(--gr-border)] max-h-[42%] min-h-[168px]">
        <div className="flex items-center justify-between px-3 py-2 bg-[var(--gr-bg-studio)] border-b border-[var(--gr-border)]">
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[var(--gr-accent-vector)]" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-text)]">
              Layers
            </span>
          </div>
          <span
            data-testid="gr-layer-count"
            className="px-1.5 py-0.5 rounded bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[11px] font-mono text-[var(--gr-accent-vector)]"
          >
            {artboard.layers.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto gr-scroll p-1.5 space-y-1">
          {artboard.layers.length === 0 ? (
            <div className="p-3 text-center text-xs text-[var(--gr-text-muted)]">
              No layers yet. Pick a shape tool on the left or open AI Architect.
            </div>
          ) : (
            [...artboard.layers].reverse().map((layer, revIdx) => {
              const actualIndex = artboard.layers.length - 1 - revIdx;
              const isSelected = selectedLayer?.id === layer.id;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`group flex items-center gap-1.5 px-2 py-1.5 rounded text-xs cursor-pointer border transition-colors ${
                    isSelected
                      ? 'bg-[var(--gr-accent-vector)]/15 border-[var(--gr-accent-vector)]/50 text-[var(--gr-text)]'
                      : 'bg-transparent border-transparent hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateLayer(layer.id, { visible: !layer.visible });
                    }}
                    className="p-0.5 rounded hover:bg-[var(--gr-bg-studio)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                  >
                    {layer.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 opacity-45" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateLayer(layer.id, { locked: !layer.locked });
                    }}
                    className="p-0.5 rounded hover:bg-[var(--gr-bg-studio)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
                    title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                  >
                    {layer.locked ? (
                      <Lock className="w-3 h-3 text-[var(--gr-accent-amber)]" />
                    ) : (
                      <Unlock className="w-3 h-3 opacity-45" />
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="truncate font-medium text-[var(--gr-text)]">{layer.name}</div>
                    <div className="text-[10px] font-mono text-[var(--gr-text-dim)]">
                      {layer.shape.kind} · {layer.modifiers.length} mod
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                    <button
                      type="button"
                      disabled={actualIndex === artboard.layers.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderLayer(layer.id, 1);
                      }}
                      className="p-0.5 rounded hover:bg-[var(--gr-bg-studio)] disabled:opacity-25"
                      title="Move layer forward"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={actualIndex === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderLayer(layer.id, -1);
                      }}
                      className="p-0.5 rounded hover:bg-[var(--gr-bg-studio)] disabled:opacity-25"
                      title="Move layer backward"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateLayer(layer.id);
                      }}
                      className="p-0.5 rounded hover:bg-[var(--gr-bg-studio)]"
                      title="Duplicate layer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteLayer(layer.id);
                      }}
                      className="p-0.5 rounded hover:bg-[var(--gr-danger)]/20 hover:text-[var(--gr-danger)]"
                      title="Delete layer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Properties & Modifiers Inspector */}
      <div className="flex-1 overflow-y-auto gr-scroll p-3 space-y-4">
        {!selectedLayer ? (
          <div className="space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-text-muted)]">
              Artboard Properties
            </h3>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--gr-text-muted)]">Artboard Name</span>
              <input
                type="text"
                value={artboard.name}
                onChange={(e) => onUpdateArtboard({ name: e.target.value })}
                className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)] text-xs"
              />
            </label>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--gr-text-muted)]">Canvas Backdrop</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  className="gr-swatch"
                  value={artboard.background}
                  onChange={(e) => onUpdateArtboard({ background: e.target.value })}
                />
                <span className="font-mono text-[11px] text-[var(--gr-text-muted)]">
                  {artboard.background}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--gr-text-muted)]">Width</span>
                <input
                  type="number"
                  min={200}
                  max={2400}
                  value={artboard.width}
                  onChange={(e) =>
                    onUpdateArtboard({ width: Math.max(200, Number(e.target.value) || 800) })
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)] font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--gr-text-muted)]">Height</span>
                <input
                  type="number"
                  min={200}
                  max={2400}
                  value={artboard.height}
                  onChange={(e) =>
                    onUpdateArtboard({ height: Math.max(200, Number(e.target.value) || 600) })
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)] font-mono text-xs"
                />
              </label>
            </div>
          </div>
        ) : (
          <>
            {/* Layer Blending & Opacity */}
            <section className="space-y-2.5 pb-3 border-b border-[var(--gr-border)]">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-accent-vector)]">
                Layer Properties
              </h3>
              <input
                type="text"
                aria-label="Layer name"
                value={selectedLayer.name}
                onChange={(e) => onUpdateLayer(selectedLayer.id, { name: e.target.value })}
                className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)] text-xs font-medium"
              />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--gr-text-muted)]">Blend Mode</span>
                  <select
                    value={selectedLayer.blendMode}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        blendMode: e.target.value as BlendMode,
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)] text-xs"
                  >
                    {BLEND_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--gr-text-muted)]">
                    <span>Opacity</span>
                    <span className="font-mono text-[var(--gr-text)]">
                      {Math.round(selectedLayer.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selectedLayer.opacity}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { opacity: Number(e.target.value) })
                    }
                    className="gr-slider w-full mt-1.5"
                  />
                </label>
              </div>
            </section>

            {/* Quick Fill & Stroke Color Pickers */}
            {activeStyleModifier && (
              <section className="space-y-2.5 pb-3 border-b border-[var(--gr-border)]">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-accent-style)]">
                  Fill &amp; Stroke
                </h3>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--gr-text-muted)]">Fill Color</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      className="gr-swatch"
                      value={
                        activeStyleModifier.fill === 'none'
                          ? '#65bbe5'
                          : activeStyleModifier.fill
                      }
                      onChange={(e) =>
                        onUpdateModifier(selectedLayer.id, activeStyleModifier.id, {
                          ...activeStyleModifier,
                          fill: e.target.value,
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateModifier(selectedLayer.id, activeStyleModifier.id, {
                          ...activeStyleModifier,
                          fill: activeStyleModifier.fill === 'none' ? '#65bbe5' : 'none',
                        })
                      }
                      className="px-1.5 py-0.5 rounded text-[10px] border border-[var(--gr-border)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
                    >
                      {activeStyleModifier.fill === 'none' ? 'Solid' : 'No Fill'}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--gr-text-muted)]">Stroke Color</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      className="gr-swatch"
                      value={
                        activeStyleModifier.stroke === 'none'
                          ? '#e6f5ff'
                          : activeStyleModifier.stroke
                      }
                      onChange={(e) =>
                        onUpdateModifier(selectedLayer.id, activeStyleModifier.id, {
                          ...activeStyleModifier,
                          stroke: e.target.value,
                          strokeWidth:
                            activeStyleModifier.strokeWidth <= 0
                              ? 2
                              : activeStyleModifier.strokeWidth,
                        })
                      }
                    />
                    <input
                      type="number"
                      min={0}
                      max={24}
                      step={0.5}
                      value={activeStyleModifier.strokeWidth}
                      onChange={(e) =>
                        onUpdateModifier(selectedLayer.id, activeStyleModifier.id, {
                          ...activeStyleModifier,
                          strokeWidth: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-14 px-1.5 py-0.5 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                      title="Stroke width (px)"
                    />
                  </div>
                </div>
                <label className="block space-y-1 text-[11px] text-[var(--gr-text-muted)]">
                  <span>Dash Pattern (e.g. 6 4)</span>
                  <input
                    type="text"
                    value={activeStyleModifier.strokeDasharray}
                    placeholder="solid"
                    onChange={(e) =>
                      onUpdateModifier(selectedLayer.id, activeStyleModifier.id, {
                        ...activeStyleModifier,
                        strokeDasharray: e.target.value,
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                  />
                </label>
              </section>
            )}

            {/* Shape Geometry Inputs */}
            <section className="space-y-2 pb-3 border-b border-[var(--gr-border)]">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-accent-teal)]">
                Shape Node ({selectedLayer.shape.kind})
              </h3>

              {selectedLayer.shape.kind === 'rect' && (() => {
                const rectShape = selectedLayer.shape;
                return (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['X', 'x'],
                        ['Y', 'y'],
                        ['Width', 'width'],
                        ['Height', 'height'],
                        ['Radius', 'rx'],
                      ] as const
                    ).map(([label, field]) => (
                      <label key={field} className="space-y-0.5">
                        <span className="text-[11px] text-[var(--gr-text-muted)]">{label}</span>
                        <input
                          type="number"
                          value={rectShape[field]}
                          onChange={(e) =>
                            onUpdateShape(selectedLayer.id, {
                              ...rectShape,
                              [field]: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                        />
                      </label>
                    ))}
                  </div>
                );
              })()}

              {selectedLayer.shape.kind === 'ellipse' && (() => {
                const ellipseShape = selectedLayer.shape;
                return (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['Center X', 'cx'],
                        ['Center Y', 'cy'],
                        ['Radius X', 'rx'],
                        ['Radius Y', 'ry'],
                      ] as const
                    ).map(([label, field]) => (
                      <label key={field} className="space-y-0.5">
                        <span className="text-[11px] text-[var(--gr-text-muted)]">{label}</span>
                        <input
                          type="number"
                          value={ellipseShape[field]}
                          onChange={(e) =>
                            onUpdateShape(selectedLayer.id, {
                              ...ellipseShape,
                              [field]: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                        />
                      </label>
                    ))}
                  </div>
                );
              })()}

              {selectedLayer.shape.kind === 'polygon' && (() => {
                const polyShape = selectedLayer.shape;
                return (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['Sides', 'sides'],
                        ['Radius', 'radius'],
                        ['Inner R', 'innerRadius'],
                        ['Rotation', 'rotation'],
                      ] as const
                    ).map(([label, field]) => (
                      <label key={field} className="space-y-0.5">
                        <span className="text-[11px] text-[var(--gr-text-muted)]">{label}</span>
                        <input
                          type="number"
                          value={polyShape[field]}
                          onChange={(e) =>
                            onUpdateShape(selectedLayer.id, {
                              ...polyShape,
                              [field]: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                        />
                      </label>
                    ))}
                    <label className="col-span-2 flex items-center justify-between pt-1 text-[11px] text-[var(--gr-text-muted)]">
                      <span>Star Mode</span>
                      <input
                        type="checkbox"
                        checked={polyShape.isStar}
                        onChange={(e) =>
                          onUpdateShape(selectedLayer.id, {
                            ...polyShape,
                            isStar: e.target.checked,
                          })
                        }
                      />
                    </label>
                  </div>
                );
              })()}

              {selectedLayer.shape.kind === 'text' && (
                <div className="space-y-2 text-xs">
                  <input
                    type="text"
                    value={selectedLayer.shape.content}
                    onChange={(e) =>
                      onUpdateShape(selectedLayer.id, {
                        ...selectedLayer.shape,
                        content: e.target.value,
                      } as ShapeNode)
                    }
                    className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] text-[var(--gr-text)] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[11px] text-[var(--gr-text-muted)]">Font Size</span>
                      <input
                        type="number"
                        min={8}
                        max={200}
                        value={selectedLayer.shape.fontSize}
                        onChange={(e) =>
                          onUpdateShape(selectedLayer.id, {
                            ...selectedLayer.shape,
                            fontSize: Math.max(8, Number(e.target.value) || 18),
                          } as ShapeNode)
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] text-[var(--gr-text-muted)]">Tracking</span>
                      <input
                        type="number"
                        min={-2}
                        max={32}
                        value={selectedLayer.shape.letterSpacing}
                        onChange={(e) =>
                          onUpdateShape(selectedLayer.id, {
                            ...selectedLayer.shape,
                            letterSpacing: Number(e.target.value) || 0,
                          } as ShapeNode)
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--gr-bg-input)] border border-[var(--gr-border)] font-mono text-xs text-[var(--gr-text)]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {selectedLayer.shape.kind === 'path' && (
                <label className="flex items-center justify-between text-xs text-[var(--gr-text-muted)]">
                  <span>Closed Bezier Path ({selectedLayer.shape.points.length} pts)</span>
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
              )}
            </section>

            {/* Modifier Stack Summary */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gr-accent-amber)]">
                  Procedural Modifiers
                </h3>
                <span className="text-[10px] font-mono text-[var(--gr-text-dim)]">
                  {selectedLayer.modifiers.length} active
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {MODIFIER_ADD_OPTIONS.map((opt) => (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => onAddModifier(selectedLayer.id, opt.type)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[var(--gr-bg-elevated)] hover:bg-[var(--gr-accent-vector)]/20 border border-[var(--gr-border)] text-[var(--gr-text)] transition-colors"
                  >
                    <Plus className="w-2.5 h-2.5 text-[var(--gr-accent-vector)]" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 pt-1">
                {selectedLayer.modifiers.map((mod) => (
                  <div
                    key={mod.id}
                    className="flex items-center justify-between px-2 py-1.5 rounded bg-[var(--gr-bg-studio)] border border-[var(--gr-border)] text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={mod.enabled}
                        onChange={(e) =>
                          onUpdateModifier(selectedLayer.id, mod.id, {
                            ...mod,
                            enabled: e.target.checked,
                          })
                        }
                        aria-label={`Toggle ${mod.type} modifier`}
                      />
                      <span className="truncate font-medium text-[var(--gr-text)]">
                        {mod.type.replace('_', ' ')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveModifier(selectedLayer.id, mod.id)}
                      className="p-0.5 rounded text-[var(--gr-text-muted)] hover:text-[var(--gr-danger)]"
                      title="Remove modifier"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
