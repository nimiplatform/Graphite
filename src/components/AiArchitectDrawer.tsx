import React, { useMemo, useRef, useState } from 'react';
import { Check, Loader2, Sparkles, Square, Wand2, X } from 'lucide-react';
import { evaluateArtboard, matrixToSvgTransform } from '../core/graph';
import type { Artboard } from '../core/types';
import {
  SAMPLE_ARCHITECT_BRIEF,
  SLOT_VECTOR_ARCHITECT,
  streamVectorArchitectPlan,
  type GeneratedVectorPlan,
} from '../nimi/architect';

interface AiArchitectDrawerProps {
  readonly open: boolean;
  readonly artboard: Artboard;
  readonly onClose: () => void;
  readonly onInsertPlan: (plan: GeneratedVectorPlan, applyBackdrop: boolean) => void;
}

export const AiArchitectDrawer: React.FC<AiArchitectDrawerProps> = ({
  open,
  artboard,
  onClose,
  onInsertPlan,
}) => {
  const [brief, setBrief] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [plan, setPlan] = useState<GeneratedVectorPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applyBackdrop, setApplyBackdrop] = useState(false);
  const [insertedToast, setInsertedToast] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const previewEvaluated = useMemo(() => {
    if (!plan) return null;
    const previewArtboard: Artboard = {
      ...artboard,
      id: 'preview_ai_plan',
      name: plan.title,
      background: plan.background,
      showGrid: false,
      layers: plan.layers,
    };
    return evaluateArtboard(previewArtboard);
  }, [artboard, plan]);

  if (!open) return null;

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleGenerate = async () => {
    if (streaming) {
      handleCancel();
      return;
    }
    setError(null);
    setInsertedToast(false);
    setStreamPreview('');
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      const outcome = await streamVectorArchitectPlan({
        brief,
        artboard,
        signal: controller.signal,
        onDelta: (_delta, accumulated) => {
          setStreamPreview(accumulated);
        },
      });
      if (outcome.status === 'completed') {
        setPlan(outcome.plan);
      } else if (outcome.status === 'failed') {
        setError(outcome.message);
      }
      // `connection-required` and `cancelled` exit cleanly; <nimi-shell> handles Nimi Center guidance.
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleApply = () => {
    if (!plan) return;
    onInsertPlan(plan, applyBackdrop);
    setInsertedToast(true);
  };

  return (
    <div
      data-testid="gr-ai-drawer"
      role="dialog"
      aria-label="AI Vector & Node-Graph Architect"
      className="fixed top-12 right-0 bottom-0 w-[410px] max-w-[94vw] z-40 bg-[var(--gr-bg-panel)] border-l border-[var(--gr-border-strong)] shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header with on-demand <nimi-model-pill> */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[var(--gr-bg-studio)] border-b border-[var(--gr-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[var(--gr-accent-vector)] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-[var(--gr-text)] truncate">
              AI Vector Architect
            </h2>
            <p className="text-[10px] text-[var(--gr-text-muted)] truncate">
              On-demand procedural SVG &amp; node-graph synthesis
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
          aria-label="Close AI Vector Architect"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Model Pill Bar (mounted ONLY inside this on-demand AI drawer) */}
      <div className="flex items-center justify-between gap-2 px-4 py-2 bg-[var(--gr-bg-canvas)] border-b border-[var(--gr-border)]">
        <span className="text-[11px] text-[var(--gr-text-muted)]">Model Slot</span>
        <nimi-model-pill slot-id={SLOT_VECTOR_ARCHITECT}></nimi-model-pill>
      </div>

      {/* Drawer Content */}
      <div className="flex-1 overflow-y-auto gr-scroll p-4 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="gr-ai-brief-input"
              className="text-xs font-medium text-[var(--gr-text)]"
            >
              Visual Design Brief
            </label>
            <button
              type="button"
              data-testid="gr-ai-sample-btn"
              onClick={() => {
                setBrief(SAMPLE_ARCHITECT_BRIEF);
                setError(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--gr-bg-elevated)] hover:bg-[var(--gr-accent-vector)]/20 text-[var(--gr-accent-vector)] border border-[var(--gr-border)] transition-colors"
            >
              <Wand2 className="w-3 h-3" />
              <span>Sample Brief</span>
            </button>
          </div>

          <textarea
            id="gr-ai-brief-input"
            data-testid="gr-ai-input"
            rows={4}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="Describe a logo, emblem, geometric pattern, or procedural composition..."
            className="w-full px-3 py-2 rounded-md bg-[var(--gr-bg-input)] border border-[var(--gr-border)] focus:border-[var(--gr-accent-vector)] focus:outline-none text-xs text-[var(--gr-text)] leading-relaxed resize-y"
          />

          <button
            type="button"
            data-testid="gr-ai-generate-btn"
            onClick={() => void handleGenerate()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-semibold bg-[var(--gr-accent-cobalt)] hover:brightness-110 text-white shadow-sm transition-all cursor-pointer"
          >
            {streaming ? (
              <>
                <Square className="w-3.5 h-3.5" />
                <span>Stop Synthesis</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate Procedural Vector Graph</span>
              </>
            )}
          </button>
        </div>

        {/* Error Output */}
        {error && (
          <div
            data-testid="gr-ai-error"
            role="alert"
            className="p-3 rounded-md bg-[var(--gr-danger)]/15 border border-[var(--gr-danger)]/50 text-xs text-[var(--gr-text)]"
          >
            {error}
          </div>
        )}

        {/* Streaming Progress */}
        {streaming && (
          <div className="p-3 rounded-md bg-[var(--gr-bg-studio)] border border-[var(--gr-border)] space-y-2">
            <div className="flex items-center gap-2 text-xs text-[var(--gr-accent-vector)]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Synthesizing procedural node graph...</span>
            </div>
            {streamPreview && (
              <pre className="max-h-28 overflow-auto gr-scroll text-[10px] font-mono text-[var(--gr-text-muted)] whitespace-pre-wrap break-all">
                {streamPreview.slice(-400)}
              </pre>
            )}
          </div>
        )}

        {/* Live Compiled Preview & Apply */}
        {plan && previewEvaluated && (
          <div className="space-y-3 rounded-lg bg-[var(--gr-bg-studio)] border border-[var(--gr-border-strong)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[var(--gr-text)] truncate">
                  {plan.title}
                </h3>
                <p className="text-[11px] font-mono text-[var(--gr-text-muted)]">
                  {plan.layers.length} layers · {previewEvaluated.totalNodes} nodes ·{' '}
                  {previewEvaluated.totalInstances} instances
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {plan.palette.slice(0, 5).map((hex, i) => (
                  <span
                    key={`${hex}-${i}`}
                    title={hex}
                    className="w-4 h-4 rounded-full border border-white/20"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Live Preview SVG */}
            <div className="rounded border border-[var(--gr-border)] overflow-hidden bg-[var(--gr-bg-canvas)]">
              <svg
                viewBox={`0 0 ${artboard.width} ${artboard.height}`}
                className="w-full h-44 block"
              >
                <rect
                  width={artboard.width}
                  height={artboard.height}
                  fill={plan.background}
                />
                {previewEvaluated.layers.map((layer) => (
                  <g key={layer.layerId} opacity={layer.opacity}>
                    {layer.instances.map((inst) => {
                      const transform = matrixToSvgTransform(inst.matrix) || undefined;
                      if (inst.primitive.kind === 'path') {
                        return (
                          <path
                            key={inst.key}
                            d={inst.primitive.d}
                            fill={inst.style.fill}
                            fillOpacity={inst.style.fillOpacity}
                            stroke={inst.style.strokeWidth > 0 ? inst.style.stroke : 'none'}
                            strokeWidth={inst.style.strokeWidth}
                            strokeOpacity={inst.style.strokeOpacity}
                            transform={transform}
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
                          fill={inst.style.fill}
                          transform={transform}
                        >
                          {inst.primitive.content}
                        </text>
                      );
                    })}
                  </g>
                ))}
              </svg>
            </div>

            {/* Layer Breakdown */}
            <ul className="space-y-1 text-[11px] text-[var(--gr-text-muted)]">
              {plan.layers.map((layer) => (
                <li
                  key={layer.id}
                  className="flex items-center justify-between px-2 py-1 rounded bg-[var(--gr-bg-panel)] border border-[var(--gr-border)]"
                >
                  <span className="truncate text-[var(--gr-text)]">{layer.name}</span>
                  <span className="font-mono text-[10px] text-[var(--gr-accent-teal)] shrink-0 ml-2">
                    {layer.shape.kind} → {layer.modifiers.map((m) => m.type).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>

            <label className="flex items-center gap-2 text-[11px] text-[var(--gr-text-muted)]">
              <input
                type="checkbox"
                checked={applyBackdrop}
                onChange={(e) => setApplyBackdrop(e.target.checked)}
              />
              <span>Also adopt generated artboard backdrop ({plan.background})</span>
            </label>

            <button
              type="button"
              data-testid="gr-ai-apply-btn"
              onClick={handleApply}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-semibold bg-[var(--gr-accent-teal)] hover:brightness-110 text-[#0b1418] transition-all cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Insert into Canvas (+{plan.layers.length} layers)</span>
            </button>

            {insertedToast && (
              <p className="text-[11px] text-center text-[var(--gr-accent-graphic)]">
                Inserted {plan.layers.length} procedural layers into &ldquo;{artboard.name}&rdquo;.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
