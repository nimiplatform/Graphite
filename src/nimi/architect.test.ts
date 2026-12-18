import { describe, expect, it, vi } from 'vitest';
import { createStarterWorkspace } from '../core/presets';
import {
  ARCHITECT_MAX_TOKENS,
  parseVectorArchitectResponse,
  SAMPLE_ARCHITECT_BRIEF,
  SLOT_VECTOR_ARCHITECT,
  streamVectorArchitectPlan,
} from './architect';
import { NIMI_CONNECTION_REQUIRED_REASON_CODE, type RequireRuntimeFn } from './runtime';

describe('AI Vector & Node-Graph Architect', () => {
  it('parses fenced JSON with shapes[] + modifiers[] + palette[] + title into valid procedural layers', () => {
    const raw = `Here is your emblem design:
\`\`\`json
{
  "title": "Nordic Aurora Emblem",
  "background": "#0f1722",
  "palette": ["#2dd4bf", "#e4bb72", "#65bbe5"],
  "shapes": [
    {
      "name": "Aurora Star Rays",
      "kind": "polygon",
      "cx": 400,
      "cy": 250,
      "radius": 24,
      "innerRadius": 10,
      "sides": 3,
      "isStar": false,
      "rotation": 0,
      "modifiers": [
        { "type": "radial_array", "count": 10, "radius": 120, "centerX": 400, "centerY": 250 },
        { "type": "style", "fill": "#e4bb72", "stroke": "none", "strokeWidth": 0 }
      ]
    },
    {
      "name": "Twin Mountain Peak",
      "kind": "path",
      "closed": true,
      "points": [
        { "x": 260, "y": 380, "handleInX": 260, "handleInY": 380, "handleOutX": 300, "handleOutY": 310 },
        { "x": 400, "y": 210, "handleInX": 370, "handleInY": 240, "handleOutX": 430, "handleOutY": 240 },
        { "x": 540, "y": 380, "handleInX": 500, "handleInY": 310, "handleOutX": 540, "handleOutY": 380 }
      ],
      "fill": "#2dd4bf",
      "stroke": "#65bbe5",
      "strokeWidth": 2
    },
  ]
}
\`\`\``;

    const plan = parseVectorArchitectResponse(raw, SAMPLE_ARCHITECT_BRIEF);
    expect(plan.title).toBe('Nordic Aurora Emblem');
    expect(plan.palette).toEqual(['#2dd4bf', '#e4bb72', '#65bbe5']);
    expect(plan.layers).toHaveLength(2);
    expect(plan.layers[0]!.modifiers.some((m) => m.type === 'radial_array')).toBe(true);
    expect(plan.layers[1]!.shape.kind).toBe('path');
    expect(plan.layers[1]!.modifiers.some((m) => m.type === 'style')).toBe(true);
  });

  it('rejects output without valid JSON shapes', () => {
    expect(() => parseVectorArchitectResponse('Just plain text without JSON')).toThrow(
      /valid Graphite vector JSON/i,
    );
  });

  it('calls requireNimiRuntime with vector_architect slot and streams maxTokens 2800', async () => {
    const artboard = createStarterWorkspace().artboards[0]!;
    const jsonChunk = JSON.stringify({
      title: 'Aurora Crest',
      palette: ['#2dd4bf', '#e4bb72'],
      layers: [
        {
          name: 'Crest Ring',
          shape: { kind: 'ellipse', cx: 400, cy: 280, rx: 120, ry: 120 },
          modifiers: [{ type: 'style', fill: 'none', stroke: '#2dd4bf', strokeWidth: 3 }],
        },
      ],
    });

    const streamTurn = vi.fn().mockResolvedValue({
      cancel: vi.fn(),
      async *[Symbol.asyncIterator]() {
        yield { type: 'delta', text: '```json\n' };
        yield { type: 'delta', text: jsonChunk };
        yield { type: 'delta', text: '\n```' };
        yield { type: 'completed' };
      },
    });

    const requireRuntimeFn: RequireRuntimeFn = vi.fn().mockResolvedValue({
      ok: true,
      scope: {
        signal: new AbortController().signal,
        client: {
          ai: { text: { streamTurn } },
        },
      },
    });

    const deltas: string[] = [];
    const outcome = await streamVectorArchitectPlan({
      brief: SAMPLE_ARCHITECT_BRIEF,
      artboard,
      requireRuntimeFn,
      onDelta: (delta) => deltas.push(delta),
    });

    expect(requireRuntimeFn).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Vector Architect',
        slotId: SLOT_VECTOR_ARCHITECT,
      }),
    );
    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: SLOT_VECTOR_ARCHITECT },
        maxTokens: ARCHITECT_MAX_TOKENS,
      }),
    );
    expect(ARCHITECT_MAX_TOKENS).toBe(2800);
    expect(deltas.length).toBe(3);
    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.plan.title).toBe('Aurora Crest');
      expect(outcome.plan.layers).toHaveLength(1);
    }
  });

  it('returns connection-required cleanly when runtime is unavailable', async () => {
    const artboard = createStarterWorkspace().artboards[0]!;
    const requireRuntimeFn: RequireRuntimeFn = vi.fn().mockResolvedValue({
      ok: false,
      reason: 'disconnected',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    });

    const outcome = await streamVectorArchitectPlan({
      brief: SAMPLE_ARCHITECT_BRIEF,
      artboard,
      requireRuntimeFn,
    });
    expect(outcome.status).toBe('connection-required');
  });
});
