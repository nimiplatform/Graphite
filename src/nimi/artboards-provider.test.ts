import { describe, expect, it, vi } from 'vitest';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { createStarterWorkspace } from '../core/presets';
import {
  dispatchGraphiteArtboardsOperation,
  GRAPHITE_ARTBOARDS_INTEGRATION_ID,
  GRAPHITE_ARTBOARDS_OPERATIONS,
  GRAPHITE_OP_ARTBOARDS_EXPORT_SVG,
  GRAPHITE_OP_ARTBOARDS_LIST,
  resolveGraphiteArtboardsIntegrationOnDemand,
  serveGraphiteArtboardsScope,
  type ArtboardsExportSvgOutput,
  type ArtboardsListOutput,
} from './artboards-provider';
import type { RequireRuntimeFn } from './runtime';

describe('Graphite Artboards Integration Provider (io.github.nimiplatform.graphite.artboards.v1)', () => {
  it('declares strict Nimi v2 operations with retryPolicy none and supportsCancel false', () => {
    expect(GRAPHITE_ARTBOARDS_INTEGRATION_ID).toBe(
      'io.github.nimiplatform.graphite.artboards.v1',
    );
    expect(GRAPHITE_ARTBOARDS_OPERATIONS).toHaveLength(2);
    for (const op of GRAPHITE_ARTBOARDS_OPERATIONS) {
      expect(op.retryPolicy).toBe('none');
      expect(op.supportsCancel).toBe(false);
      expect(op.effect).toBe('read');
    }
    expect(GRAPHITE_ARTBOARDS_OPERATIONS.map((o) => o.name)).toEqual([
      GRAPHITE_OP_ARTBOARDS_LIST,
      GRAPHITE_OP_ARTBOARDS_EXPORT_SVG,
    ]);
  });

  it('dispatches artboards.list and artboards.export_svg cleanly', () => {
    const workspace = createStarterWorkspace();
    const store = { readWorkspace: () => workspace };

    const listResult = dispatchGraphiteArtboardsOperation(
      store,
      GRAPHITE_OP_ARTBOARDS_LIST,
      JSON.stringify({ query: 'mandala' }),
      '2026-06-01T00:00:00.000Z',
    ) as ArtboardsListOutput;

    expect(listResult.totalArtboards).toBe(3);
    expect(listResult.returnedCount).toBe(1);
    expect(listResult.artboards[0]!.id).toBe('art_radial_mandala');
    expect(listResult.artboards[0]!.layerCount).toBe(4);

    const svgResult = dispatchGraphiteArtboardsOperation(
      store,
      GRAPHITE_OP_ARTBOARDS_EXPORT_SVG,
      JSON.stringify({ artboardId: 'art_isometric_badge' }),
      '2026-06-01T00:00:00.000Z',
    ) as ArtboardsExportSvgOutput;

    expect(svgResult.artboardId).toBe('art_isometric_badge');
    expect(svgResult.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svgResult.svg).toContain('GRAPHITE NODE CORE');

    expect(() =>
      dispatchGraphiteArtboardsOperation(
        store,
        GRAPHITE_OP_ARTBOARDS_EXPORT_SVG,
        JSON.stringify({ artboardId: 'nonexistent' }),
      ),
    ).toThrow('GRAPHITE_ARTBOARD_NOT_FOUND');
  });

  it('omits action in requireNimiRuntime and resolves direct scope.client.integration', async () => {
    const mockIntegration: NimiAppIntegrationProvider = {
      registerProvider: vi.fn(),
      unregisterProvider: vi.fn(),
      pollProvider: vi.fn(),
      completeProvider: vi.fn(),
    };
    const requireRuntimeFn: RequireRuntimeFn = vi.fn().mockResolvedValue({
      ok: true,
      scope: {
        signal: new AbortController().signal,
        client: { integration: mockIntegration },
      },
    });

    const resolved = await resolveGraphiteArtboardsIntegrationOnDemand({
      requireRuntimeFn,
    });
    expect(resolved).toBe(mockIntegration);

    const callArg = (requireRuntimeFn as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(callArg).toBeDefined();
    expect('action' in callArg).toBe(false);
    expect('slotId' in callArg).toBe(false);
  });

  it('serves registered provider calls and unregisters on abort', async () => {
    const workspace = createStarterWorkspace();
    const controller = new AbortController();
    let pollIndex = 0;

    const completedCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];
    const provider: NimiAppIntegrationProvider = {
      registerProvider: vi.fn().mockResolvedValue({ targetRef: 'target-1' }),
      unregisterProvider: vi.fn().mockResolvedValue(undefined),
      pollProvider: vi.fn().mockImplementation(async () => {
        pollIndex += 1;
        if (pollIndex === 1) {
          return {
            calls: [
              {
                callId: 'call-1',
                targetRef: 'target-1',
                operation: GRAPHITE_OP_ARTBOARDS_EXPORT_SVG,
                inputJson: '{}',
              },
            ],
          };
        }
        controller.abort();
        return { calls: [] };
      }),
      completeProvider: vi.fn().mockImplementation(async (payload) => {
        completedCalls.push(payload);
      }),
    };

    await serveGraphiteArtboardsScope(
      provider,
      { readWorkspace: () => workspace },
      controller.signal,
    );

    expect(provider.registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: GRAPHITE_ARTBOARDS_INTEGRATION_ID,
      }),
    );
    expect(completedCalls).toHaveLength(1);
    expect(completedCalls[0]!.errorCode).toBe('');
    expect(completedCalls[0]!.resultJson).toContain('Geometric Solar Emblem');
    expect(provider.unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-1' });
  });
});
