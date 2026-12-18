import {
  getNimiShell,
  isNimiConnectionRequiredResult,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiRequireRuntimeBlockedResult,
  type NimiRequireRuntimeOptions,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from '@nimiplatform/app-shell';

export const SLOT_VECTOR_ARCHITECT = 'vector_architect';

export { isNimiConnectionRequiredResult, NIMI_CONNECTION_REQUIRED_REASON_CODE };
export type {
  NimiRequireRuntimeBlockedResult,
  NimiRequireRuntimeOptions,
  NimiRequireRuntimeResult,
};

export type RequireRuntimeFn = (
  options?: NimiRequireRuntimeOptions,
) => Promise<NimiRequireRuntimeResult>;

let customRequireRuntime: RequireRuntimeFn | null = null;
const activeCancelHandlers = new Set<() => void>();

export function setRequireRuntimeOverride(fn: RequireRuntimeFn | null): void {
  customRequireRuntime = fn;
}

export async function guardNimiRuntime(
  options: NimiRequireRuntimeOptions,
): Promise<NimiRequireRuntimeResult> {
  const fn = customRequireRuntime ?? requireNimiRuntime;
  return fn(options);
}

/**
 * On-demand runtime guard for cross-app integration calls.
 * Explicitly omits `action` per Nimi v2 integration contract.
 */
export async function guardNimiIntegrationRuntime(
  options: Omit<NimiRequireRuntimeOptions, 'action' | 'slotId'> = {},
): Promise<NimiRequireRuntimeResult> {
  const fn = customRequireRuntime ?? requireNimiRuntime;
  return fn({
    ...(options.feature ? { feature: options.feature } : {}),
    ...(options.silent !== undefined ? { silent: options.silent } : {}),
    ...(options.root ? { root: options.root } : {}),
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

export function registerActiveNimiOperation(cancel: () => void): () => void {
  activeCancelHandlers.add(cancel);
  return () => {
    activeCancelHandlers.delete(cancel);
  };
}

export function abortAllActiveNimiOperations(): number {
  const handlers = [...activeCancelHandlers];
  activeCancelHandlers.clear();
  for (const cancel of handlers) {
    try {
      cancel();
    } catch {
      // Best-effort abort during disconnect or unmount
    }
  }
  return handlers.length;
}

export function getActiveNimiOperationCount(): number {
  return activeCancelHandlers.size;
}

export interface PassiveLifecycleObserverOptions {
  /** Called on transient disconnect (`retained: true`); local artboards/layers are NEVER cleared. */
  readonly onTransientDisconnect?: () => void;
  /** Called only when session is explicitly revoked or signed out (`retained: false`). */
  readonly onSessionCleared?: () => void;
  readonly resolveShell?: () => Promise<NimiShellElement | null>;
}

/**
 * Passively attaches lifecycle listeners to the empty sibling `<nimi-shell>`.
 * Never calls `requireNimiRuntime()` on startup and NEVER clears local artboards,
 * layers, or procedural nodes on transient `nimi:scope-change({ scope: null, retained: true })`.
 */
export function startPassiveNimiLifecycleObserver(
  options: PassiveLifecycleObserverOptions = {},
): () => void {
  let disposed = false;
  let attachedShell: NimiShellElement | null = null;

  const handleScopeChange = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        scope?: unknown;
        retained?: boolean;
        reason?: string;
      }>
    ).detail;
    const nextScope = detail ? (detail.scope ?? null) : (attachedShell?.scope ?? null);
    if (!nextScope) {
      abortAllActiveNimiOperations();
      if (
        detail?.retained === false &&
        (detail?.reason === 'revoked' || detail?.reason === 'signed-out')
      ) {
        options.onSessionCleared?.();
      } else {
        options.onTransientDisconnect?.();
      }
    }
  };

  const handleDisconnected = (event: Event) => {
    const detail = (
      event as CustomEvent<{ manual?: boolean; retained?: boolean }>
    ).detail;
    abortAllActiveNimiOperations();
    if (detail?.retained === false && detail?.manual === true) {
      options.onSessionCleared?.();
    } else {
      options.onTransientDisconnect?.();
    }
  };

  const handleRevoked = () => {
    abortAllActiveNimiOperations();
    options.onSessionCleared?.();
  };

  const attach = (shell: NimiShellElement) => {
    if (disposed || attachedShell === shell) return;
    attachedShell = shell;
    shell.addEventListener('nimi:scope-change', handleScopeChange);
    shell.addEventListener('nimi:disconnected', handleDisconnected);
    shell.addEventListener('nimi:revoked', handleRevoked);
  };

  const immediate = getNimiShell();
  if (immediate) {
    attach(immediate);
  } else if (typeof document !== 'undefined') {
    const resolver =
      options.resolveShell ??
      (() => waitForNimiShell({ timeoutMs: 8000 }).catch(() => null));
    void resolver().then((shell) => {
      if (!disposed && shell) {
        attach(shell);
      }
    });
  }

  return () => {
    disposed = true;
    if (attachedShell) {
      attachedShell.removeEventListener('nimi:scope-change', handleScopeChange);
      attachedShell.removeEventListener('nimi:disconnected', handleDisconnected);
      attachedShell.removeEventListener('nimi:revoked', handleRevoked);
      attachedShell = null;
    }
  };
}
