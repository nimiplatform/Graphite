import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { evaluateArtboard, serializeArtboardToSvg } from '../core/graph';
import { loadGraphiteWorkspace } from '../core/storage';
import type { Artboard, GraphiteWorkspace } from '../core/types';
import { guardNimiIntegrationRuntime, type RequireRuntimeFn } from './runtime';

export const GRAPHITE_ARTBOARDS_INTEGRATION_ID =
  'io.github.nimiplatform.graphite.artboards.v1';
export const GRAPHITE_ARTBOARDS_DISPLAY_NAME = 'Graphite · Procedural Artboards';
export const GRAPHITE_OP_ARTBOARDS_LIST = 'artboards.list';
export const GRAPHITE_OP_ARTBOARDS_EXPORT_SVG = 'artboards.export_svg';

export interface ArtboardsListInput {
  readonly query?: string;
  readonly limit?: number;
}

export interface ArtboardSummaryItem {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly layerCount: number;
  readonly nodeCount: number;
  readonly instanceCount: number;
  readonly active: boolean;
  readonly updatedAt: string;
}

export interface ArtboardsListOutput {
  readonly asOf: string;
  readonly activeArtboardId: string;
  readonly totalArtboards: number;
  readonly returnedCount: number;
  readonly artboards: readonly ArtboardSummaryItem[];
}

export interface ArtboardsExportSvgInput {
  readonly artboardId?: string;
}

export interface ArtboardsExportSvgOutput {
  readonly asOf: string;
  readonly artboardId: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly layerCount: number;
  readonly svg: string;
}

const ARTBOARDS_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    query: { type: 'string', maxLength: 120 },
    limit: { type: 'integer', minimum: 1, maximum: 50 },
  },
});

const ARTBOARD_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    width: { type: 'number' },
    height: { type: 'number' },
    background: { type: 'string' },
    layerCount: { type: 'integer' },
    nodeCount: { type: 'integer' },
    instanceCount: { type: 'integer' },
    active: { type: 'boolean' },
    updatedAt: { type: 'string' },
  },
  required: [
    'id',
    'name',
    'width',
    'height',
    'background',
    'layerCount',
    'nodeCount',
    'instanceCount',
    'active',
    'updatedAt',
  ],
};

const ARTBOARDS_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOf: { type: 'string' },
    activeArtboardId: { type: 'string' },
    totalArtboards: { type: 'integer' },
    returnedCount: { type: 'integer' },
    artboards: { type: 'array', items: ARTBOARD_SUMMARY_SCHEMA },
  },
  required: ['asOf', 'activeArtboardId', 'totalArtboards', 'returnedCount', 'artboards'],
});

const ARTBOARDS_EXPORT_SVG_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    artboardId: { type: 'string', maxLength: 120 },
  },
});

const ARTBOARDS_EXPORT_SVG_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOf: { type: 'string' },
    artboardId: { type: 'string' },
    name: { type: 'string' },
    width: { type: 'number' },
    height: { type: 'number' },
    layerCount: { type: 'integer' },
    svg: { type: 'string' },
  },
  required: ['asOf', 'artboardId', 'name', 'width', 'height', 'layerCount', 'svg'],
});

export const GRAPHITE_ARTBOARDS_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: GRAPHITE_OP_ARTBOARDS_LIST,
      displayName: 'List Graphite artboards',
      description:
        'List local Graphite procedural vector artboards with dimensions, layer counts, and evaluated node metrics.',
      inputSchemaJson: ARTBOARDS_LIST_INPUT_SCHEMA,
      outputSchemaJson: ARTBOARDS_LIST_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: GRAPHITE_OP_ARTBOARDS_EXPORT_SVG,
      displayName: 'Export Graphite artboard SVG',
      description:
        'Evaluate and serialize a Graphite procedural vector artboard (or the active artboard if omitted) into clean standalone SVG markup.',
      inputSchemaJson: ARTBOARDS_EXPORT_SVG_INPUT_SCHEMA,
      outputSchemaJson: ARTBOARDS_EXPORT_SVG_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

function summarizeArtboard(artboard: Artboard, activeArtboardId: string): ArtboardSummaryItem {
  const evaluated = evaluateArtboard(artboard);
  return {
    id: artboard.id,
    name: artboard.name,
    width: artboard.width,
    height: artboard.height,
    background: artboard.background,
    layerCount: artboard.layers.length,
    nodeCount: evaluated.totalNodes,
    instanceCount: evaluated.totalInstances,
    active: artboard.id === activeArtboardId,
    updatedAt: artboard.updatedAt,
  };
}

export function selectArtboardsList(
  workspace: GraphiteWorkspace,
  input: ArtboardsListInput = {},
  nowIso: string = new Date().toISOString(),
): ArtboardsListOutput {
  const queryNeedle = input.query?.trim().toLowerCase() ?? '';
  const limit = Math.min(50, Math.max(1, Math.round(input.limit ?? 25)));

  const filtered = workspace.artboards.filter((artboard) => {
    if (!queryNeedle) return true;
    const haystack = `${artboard.name} ${artboard.id} ${artboard.layers.map((l) => l.name).join(' ')}`.toLowerCase();
    return haystack.includes(queryNeedle);
  });

  const sliced = filtered
    .slice(0, limit)
    .map((a) => summarizeArtboard(a, workspace.activeArtboardId));

  return {
    asOf: nowIso,
    activeArtboardId: workspace.activeArtboardId,
    totalArtboards: workspace.artboards.length,
    returnedCount: sliced.length,
    artboards: sliced,
  };
}

export function exportArtboardSvgSnapshot(
  workspace: GraphiteWorkspace,
  input: ArtboardsExportSvgInput = {},
  nowIso: string = new Date().toISOString(),
): ArtboardsExportSvgOutput {
  const targetId = input.artboardId?.trim() || workspace.activeArtboardId;
  const artboard = workspace.artboards.find((a) => a.id === targetId);
  if (!artboard) {
    throw new Error('GRAPHITE_ARTBOARD_NOT_FOUND');
  }
  return {
    asOf: nowIso,
    artboardId: artboard.id,
    name: artboard.name,
    width: artboard.width,
    height: artboard.height,
    layerCount: artboard.layers.length,
    svg: serializeArtboardToSvg(artboard),
  };
}

export interface GraphiteArtboardsStoreAdapter {
  readonly readWorkspace: () => GraphiteWorkspace;
}

export function dispatchGraphiteArtboardsOperation(
  store: GraphiteArtboardsStoreAdapter,
  operation: string,
  inputJson: string,
  nowIso: string = new Date().toISOString(),
): unknown {
  let parsed: unknown = {};
  if (inputJson && inputJson.trim()) {
    try {
      parsed = JSON.parse(inputJson) as unknown;
    } catch {
      throw new Error('GRAPHITE_INVALID_INPUT');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('GRAPHITE_INVALID_INPUT');
  }
  const obj = parsed as Record<string, unknown>;

  if (operation === GRAPHITE_OP_ARTBOARDS_LIST) {
    return selectArtboardsList(
      store.readWorkspace(),
      {
        query: typeof obj.query === 'string' ? obj.query : undefined,
        limit:
          typeof obj.limit === 'number' && Number.isFinite(obj.limit)
            ? obj.limit
            : undefined,
      },
      nowIso,
    );
  }

  if (operation === GRAPHITE_OP_ARTBOARDS_EXPORT_SVG) {
    return exportArtboardSvgSnapshot(
      store.readWorkspace(),
      {
        artboardId: typeof obj.artboardId === 'string' ? obj.artboardId : undefined,
      },
      nowIso,
    );
  }

  throw new Error('GRAPHITE_UNSUPPORTED_OPERATION');
}

/**
 * Resolves the integration provider directly from `scope.client.integration`
 * without importing runtime code from `@nimiplatform/sdk`.
 */
export function resolveIntegrationProviderFromScope(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * On-demand helper for integration runtime access; intentionally omits `action`
 * in `requireNimiRuntime` per Nimi v2 integration contract.
 */
export async function resolveGraphiteArtboardsIntegrationOnDemand(
  options: {
    readonly silent?: boolean;
    readonly signal?: AbortSignal;
    readonly requireRuntimeFn?: RequireRuntimeFn;
  } = {},
): Promise<NimiAppIntegrationProvider | null> {
  const result = options.requireRuntimeFn
    ? await options.requireRuntimeFn({
        feature: 'Graphite Artboards Integration',
        silent: options.silent ?? true,
        ...(options.signal ? { signal: options.signal } : {}),
      })
    : await guardNimiIntegrationRuntime({
        feature: 'Graphite Artboards Integration',
        silent: options.silent ?? true,
        ...(options.signal ? { signal: options.signal } : {}),
      });
  if (!result.ok) return null;
  return resolveIntegrationProviderFromScope(result.scope);
}

export async function serveGraphiteArtboardsScope(
  provider: NimiAppIntegrationProvider,
  store: GraphiteArtboardsStoreAdapter,
  signal: AbortSignal,
  options: { readonly nowIso?: () => string } = {},
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: GRAPHITE_ARTBOARDS_INTEGRATION_ID,
    displayName: GRAPHITE_ARTBOARDS_DISPLAY_NAME,
    skill:
      'List local Graphite procedural vector artboards and export clean SVG markup for any artboard.',
    operations: [...GRAPHITE_ARTBOARDS_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25_000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('GRAPHITE_TARGET_MISMATCH');
          }
          const payload = dispatchGraphiteArtboardsOperation(
            store,
            call.operation,
            call.inputJson,
            options.nowIso?.() ?? new Date().toISOString(),
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^GRAPHITE_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'GRAPHITE_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.graphite.artboards.v1`
 * over direct `scope.client.integration` whenever a connected Runtime scope is active.
 */
export function attachGraphiteArtboardsProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readWorkspace?: () => GraphiteWorkspace;
  } = {},
): () => void {
  const store: GraphiteArtboardsStoreAdapter = {
    readWorkspace: options.readWorkspace ?? loadGraphiteWorkspace,
  };

  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveIntegrationProviderFromScope(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveGraphiteArtboardsScope(provider, store, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not granted on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
