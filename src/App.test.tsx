import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { GRAPHITE_STORAGE_KEY } from './core/storage';
import { SAMPLE_ARCHITECT_BRIEF } from './nimi/architect';
import { setRequireRuntimeOverride } from './nimi/runtime';

describe('Graphite Studio UI & Nimi v2 Lifecycle', () => {
  beforeEach(() => {
    window.localStorage.removeItem(GRAPHITE_STORAGE_KEY);
    setRequireRuntimeOverride(null);
  });

  afterEach(() => {
    setRequireRuntimeOverride(null);
    document.querySelectorAll('nimi-shell').forEach((el) => el.remove());
  });

  it('renders local-first vector studio with zero permanent Nimi chrome and cycles node graph mode', () => {
    const { container } = render(<App />);

    expect(screen.getByTestId('gr-canvas-svg')).toBeInTheDocument();
    expect(screen.getByTestId('gr-layer-count')).toHaveTextContent('6');
    expect(screen.getByTestId('gr-toggle-graph-btn')).toBeInTheDocument();
    expect(screen.getByTestId('gr-open-ai-btn')).toBeInTheDocument();

    // Drawer is closed by default, and <nimi-model-pill> MUST NOT appear outside drawer
    expect(screen.queryByTestId('gr-ai-drawer')).not.toBeInTheDocument();
    expect(container.querySelector('nimi-model-pill')).toBeNull();

    // Default split mode shows both viewport and node graph
    expect(screen.getByTestId('gr-node-graph-panel')).toBeInTheDocument();

    // Cycle split -> graph -> viewport
    fireEvent.click(screen.getByTestId('gr-toggle-graph-btn'));
    expect(screen.queryByTestId('gr-canvas-svg')).not.toBeInTheDocument();
    expect(screen.getByTestId('gr-node-graph-panel')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('gr-toggle-graph-btn'));
    expect(screen.getByTestId('gr-canvas-svg')).toBeInTheDocument();
    expect(screen.queryByTestId('gr-node-graph-panel')).not.toBeInTheDocument();
  });

  it('generates procedural vector graph in AI Architect drawer and inserts layers onto canvas', async () => {
    const aiPayload = JSON.stringify({
      title: 'Nordic Aurora Emblem',
      background: '#0e1620',
      palette: ['#2dd4bf', '#e4bb72', '#65bbe5'],
      shapes: [
        {
          name: 'Aurora Rays',
          kind: 'polygon',
          cx: 400,
          cy: 260,
          radius: 26,
          innerRadius: 10,
          sides: 3,
          isStar: false,
          rotation: 0,
          modifiers: [
            { type: 'radial_array', count: 8, radius: 110, centerX: 400, centerY: 260 },
            { type: 'style', fill: '#e4bb72', stroke: 'none', strokeWidth: 0 },
          ],
        },
        {
          name: 'Nordic Mountain',
          kind: 'polygon',
          cx: 400,
          cy: 330,
          radius: 90,
          innerRadius: 45,
          sides: 3,
          isStar: false,
          rotation: 0,
          fill: '#2dd4bf',
          stroke: '#65bbe5',
          strokeWidth: 2,
        },
      ],
    });

    setRequireRuntimeOverride(
      vi.fn().mockResolvedValue({
        ok: true,
        scope: {
          signal: new AbortController().signal,
          client: {
            ai: {
              text: {
                streamTurn: vi.fn().mockResolvedValue({
                  cancel: vi.fn(),
                  async *[Symbol.asyncIterator]() {
                    yield { type: 'delta', text: `\`\`\`json\n${aiPayload}\n\`\`\`` };
                    yield { type: 'completed' };
                  },
                }),
              },
            },
          },
        },
      }),
    );

    const { container } = render(<App />);
    const initialCount = Number(screen.getByTestId('gr-layer-count').textContent);
    expect(initialCount).toBe(6);

    // Open AI Vector Architect Drawer
    fireEvent.click(screen.getByTestId('gr-open-ai-btn'));
    const drawer = screen.getByTestId('gr-ai-drawer');
    expect(drawer).toBeInTheDocument();

    // <nimi-model-pill slot-id="vector_architect"> is mounted inside the drawer
    const pill = drawer.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('vector_architect');
    expect(container.querySelectorAll('nimi-model-pill')).toHaveLength(1);

    // Load sample brief & generate
    fireEvent.click(screen.getByTestId('gr-ai-sample-btn'));
    expect(screen.getByTestId('gr-ai-input')).toHaveValue(SAMPLE_ARCHITECT_BRIEF);

    fireEvent.click(screen.getByTestId('gr-ai-generate-btn'));
    const applyBtn = await screen.findByTestId('gr-ai-apply-btn');
    expect(applyBtn).toBeInTheDocument();

    // Insert into Canvas -> layer count increments from 6 to 8 and SVG compiles live
    fireEvent.click(applyBtn);
    await waitFor(() => {
      expect(screen.getByTestId('gr-layer-count')).toHaveTextContent(String(initialCount + 2));
    });
    expect(screen.getAllByText('Aurora Rays').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Nordic Mountain').length).toBeGreaterThanOrEqual(2);
    const canvasSvg = screen.getByTestId('gr-canvas-svg');
    expect(canvasSvg.querySelectorAll('g[data-layer-id]')).toHaveLength(initialCount + 2);
  });

  it('displays gr-ai-error when generation fails with invalid response', async () => {
    setRequireRuntimeOverride(
      vi.fn().mockResolvedValue({
        ok: true,
        scope: {
          signal: new AbortController().signal,
          client: {
            ai: {
              text: {
                streamTurn: vi.fn().mockResolvedValue({
                  cancel: vi.fn(),
                  async *[Symbol.asyncIterator]() {
                    yield {
                      type: 'failed',
                      reasonCode: 'MODEL_OVERLOADED',
                      actionHint: 'Retry shortly',
                    };
                  },
                }),
              },
            },
          },
        },
      }),
    );

    render(<App />);
    fireEvent.click(screen.getByTestId('gr-open-ai-btn'));
    fireEvent.click(screen.getByTestId('gr-ai-sample-btn'));
    fireEvent.click(screen.getByTestId('gr-ai-generate-btn'));

    const errBox = await screen.findByTestId('gr-ai-error');
    expect(errBox).toHaveTextContent(/MODEL_OVERLOADED/i);
  });

  it('retains all local artboards and layers intact on transient nimi:scope-change disconnect', async () => {
    const shell = document.createElement('nimi-shell');
    document.body.appendChild(shell);

    render(<App />);
    expect(screen.getByTestId('gr-layer-count')).toHaveTextContent('6');

    // Duplicate top layer to create an unsaved local edit
    const duplicateButtons = screen.getAllByTitle('Duplicate layer');
    fireEvent.click(duplicateButtons[0]!);
    expect(screen.getByTestId('gr-layer-count')).toHaveTextContent('7');

    // Dispatch transient disconnect event from sibling <nimi-shell>
    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: null,
          retained: true,
          reason: 'transient-disconnect',
        },
      }),
    );

    // Local artboard and layer count MUST be completely preserved
    await waitFor(() => {
      expect(screen.getByTestId('gr-layer-count')).toHaveTextContent('7');
    });
    expect(screen.getByTestId('gr-canvas-svg')).toBeInTheDocument();
  });
});
