import {
	getNimiShell,
	isNimiConnectionRequiredResult,
	isNimiSlotReady,
	NIMI_CONNECTION_REQUIRED_REASON_CODE,
	requireNimiRuntime,
	waitForNimiShell,
	type NimiAppScope,
	type NimiAppSessionSnapshot,
	type NimiRequireRuntimeBlockedResult,
	type NimiRequireRuntimeOptions,
	type NimiRequireRuntimeResult,
	type NimiScopeChangeReason,
	type NimiShellElement,
	type NimiShellEvents,
	type NimiShellSlotState,
} from "@nimiplatform/app-shell";

export const SLOT_DESIGN_ASSISTANT = "design_assistant";

export { isNimiConnectionRequiredResult, isNimiSlotReady, NIMI_CONNECTION_REQUIRED_REASON_CODE };
export type {
	NimiAppScope,
	NimiAppSessionSnapshot,
	NimiRequireRuntimeBlockedResult,
	NimiRequireRuntimeOptions,
	NimiRequireRuntimeResult,
	NimiScopeChangeReason,
	NimiShellEvents,
	NimiShellSlotState,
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

export function isDesignAssistantSlotReady(shell?: NimiShellElement | null): boolean {
	const target = shell === undefined ? getNimiShell() : shell;
	return isNimiSlotReady(target?.getSlotState?.(SLOT_DESIGN_ASSISTANT));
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
	/** Called on transient or manual disconnect; Graphite documents & canvas state are NEVER cleared. */
	readonly onTransientDisconnect?: () => void;
	/** Called when the Nimi session is explicitly signed out, revoked, or switched to another account (`viewKey`). */
	readonly onSessionCleared?: () => void;
	readonly resolveShell?: () => Promise<NimiShellElement | null>;
}

function readSnapshotIdentity(snapshot: NimiAppSessionSnapshot | null | undefined): {
	readonly status: string | null;
	readonly viewKey: string | null;
	readonly accountId: string | null;
} {
	const identity = snapshot?.identity;
	if (!identity) {
		return { status: null, viewKey: null, accountId: null };
	}
	if (identity.status === "signed-in") {
		return {
			status: "signed-in",
			viewKey: identity.viewKey ?? null,
			accountId: identity.user?.accountId ?? null,
		};
	}
	return { status: identity.status, viewKey: null, accountId: null };
}

/**
 * Passively attaches lifecycle listeners to the empty sibling `<nimi-shell>`.
 * Never calls `requireNimiRuntime()` on startup and retains the entire Graphite
 * document and editor state across transient disconnects (`retained: true`).
 * Prefers stable Hosted Web `snapshot.webView.viewKey` over per-connection `scope.viewKey`
 * and deduplicates paired shell events (`nimi:revoked` / `nimi:disconnected` / `nimi:scope-change` / `nimi:state-change`).
 */
export function startPassiveNimiLifecycleObserver(
	options: PassiveLifecycleObserverOptions = {},
): () => void {
	let disposed = false;
	let attachedShell: NimiShellElement | null = null;
	let lastViewKey: string | null = null;
	let lastIdentityViewKey: string | null = null;
	let lastAccountId: string | null = null;
	let sessionActive = false;
	let disconnectNotified = false;
	let sessionClearedForTransition = false;

	const syncIdentityFromSnapshot = (snapshot: NimiAppSessionSnapshot | null | undefined) => {
		const id = readSnapshotIdentity(snapshot);
		if (id.status === "signed-in") {
			lastIdentityViewKey = id.viewKey;
			lastAccountId = id.accountId;
			sessionActive = true;
		} else if (id.status === "signed-out") {
			lastIdentityViewKey = null;
			lastAccountId = null;
		}
	};

	const hasSwitchedIdentity = (snapshot: NimiAppSessionSnapshot | null | undefined): boolean => {
		const id = readSnapshotIdentity(snapshot);
		if (id.status !== "signed-in") return false;
		return (
			(lastAccountId !== null && id.accountId !== null && id.accountId !== lastAccountId) ||
			(lastIdentityViewKey !== null &&
				id.viewKey !== null &&
				id.viewKey !== lastIdentityViewKey)
		);
	};

	const emitTransientDisconnectOnce = () => {
		if (disconnectNotified) return;
		disconnectNotified = true;
		options.onTransientDisconnect?.();
	};

	const emitSessionClearedOnce = (
		nextConnectedViewKey: string | null = null,
		connected = nextConnectedViewKey !== null,
	) => {
		if (connected) {
			lastViewKey = nextConnectedViewKey;
			disconnectNotified = false;
			sessionClearedForTransition = false;
			sessionActive = true;
			syncIdentityFromSnapshot(attachedShell?.snapshot);
			options.onSessionCleared?.();
			return;
		}

		lastViewKey = null;
		lastIdentityViewKey = null;
		lastAccountId = null;
		disconnectNotified = false;
		sessionActive = false;
		if (sessionClearedForTransition) return;
		sessionClearedForTransition = true;
		options.onSessionCleared?.();
	};

	const handleScopeChange = (event: Event) => {
		const detail = (event as NimiShellEvents["nimi:scope-change"]).detail;
		const nextScope = detail ? (detail.scope ?? null) : (attachedShell?.scope ?? null);
		// Prefer stable Hosted Web viewKey (`detail.viewKey` / `snapshot.webView.viewKey`) over per-connection `scope.viewKey`.
		const nextViewKey =
			detail?.viewKey !== undefined
				? (detail.viewKey ??
					(nextScope
						? (attachedShell?.snapshot?.webView?.viewKey ?? nextScope.viewKey ?? null)
						: null))
				: (attachedShell?.snapshot?.webView?.viewKey ?? nextScope?.viewKey ?? null);
		const reason = detail?.reason;
		const retained = detail?.retained;
		const switchedAccount =
			(lastViewKey !== null && nextViewKey !== null && nextViewKey !== lastViewKey) ||
			(nextScope !== null && hasSwitchedIdentity(attachedShell?.snapshot));

		if (switchedAccount) {
			abortAllActiveNimiOperations();
			emitSessionClearedOnce(nextViewKey, nextScope !== null);
			return;
		}

		if (nextScope) {
			lastViewKey = nextViewKey;
			disconnectNotified = false;
			sessionClearedForTransition = false;
			sessionActive = true;
			syncIdentityFromSnapshot(attachedShell?.snapshot);
			return;
		}

		abortAllActiveNimiOperations();
		if (reason === "revoked" || reason === "signed-out" || reason === "session-changed") {
			emitSessionClearedOnce(null);
			return;
		}
		if (reason === "manual-disconnect") {
			// Hosted Web generates a fresh webView key on manual reconnect; clear lastViewKey so same-account reconnect is not treated as cross-account switch.
			lastViewKey = null;
			emitTransientDisconnectOnce();
			return;
		}
		if (retained === false && reason !== "transient-disconnect") {
			emitSessionClearedOnce(null);
			return;
		}

		if (nextViewKey !== null) {
			lastViewKey = nextViewKey;
		}
		emitTransientDisconnectOnce();
	};

	const handleDisconnected = (event: Event) => {
		const detail = (event as NimiShellEvents["nimi:disconnected"]).detail;
		abortAllActiveNimiOperations();
		if (detail?.retained === false && detail?.manual !== true) {
			emitSessionClearedOnce(null);
		} else {
			if (detail?.manual === true) {
				lastViewKey = null;
			}
			emitTransientDisconnectOnce();
		}
	};

	const handleRevoked = () => {
		abortAllActiveNimiOperations();
		emitSessionClearedOnce(null);
	};

	const handleStateChange = (event: Event) => {
		const snapshot =
			(event as NimiShellEvents["nimi:state-change"]).detail?.snapshot ?? attachedShell?.snapshot;
		if (!snapshot) return;

		const id = readSnapshotIdentity(snapshot);
		if (id.status === "signed-out") {
			if (sessionActive && !sessionClearedForTransition) {
				abortAllActiveNimiOperations();
				emitSessionClearedOnce(null);
			} else {
				lastIdentityViewKey = null;
				lastAccountId = null;
			}
			return;
		}

		if (id.status === "signed-in") {
			if (hasSwitchedIdentity(snapshot)) {
				const snapshotRuntimeScope =
					snapshot.runtime?.status === "connected" ? snapshot.runtime.scope : null;
				abortAllActiveNimiOperations();
				lastIdentityViewKey = id.viewKey;
				lastAccountId = id.accountId;
				lastViewKey = snapshot.webView?.viewKey ?? snapshotRuntimeScope?.viewKey ?? null;
				disconnectNotified = false;
				sessionClearedForTransition = false;
				sessionActive = true;
				options.onSessionCleared?.();
				return;
			}
			lastIdentityViewKey = id.viewKey;
			lastAccountId = id.accountId;
			sessionActive = true;
			sessionClearedForTransition = false;
		}
	};

	const attach = (shell: NimiShellElement) => {
		if (disposed || attachedShell === shell) return;
		attachedShell = shell;
		// Prefer stable Hosted Web `snapshot.webView.viewKey` over per-connection `scope.viewKey`.
		lastViewKey = shell.snapshot?.webView?.viewKey ?? shell.scope?.viewKey ?? null;
		syncIdentityFromSnapshot(shell.snapshot);
		if (shell.scope || lastViewKey !== null) {
			sessionActive = true;
		}
		shell.addEventListener("nimi:scope-change", handleScopeChange);
		shell.addEventListener("nimi:disconnected", handleDisconnected);
		shell.addEventListener("nimi:revoked", handleRevoked);
		shell.addEventListener("nimi:state-change", handleStateChange);
	};

	const immediate = getNimiShell();
	if (immediate) {
		attach(immediate);
	} else if (options.resolveShell || typeof document !== "undefined") {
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
			attachedShell.removeEventListener("nimi:scope-change", handleScopeChange);
			attachedShell.removeEventListener("nimi:disconnected", handleDisconnected);
			attachedShell.removeEventListener("nimi:revoked", handleRevoked);
			attachedShell.removeEventListener("nimi:state-change", handleStateChange);
			attachedShell = null;
		}
		lastViewKey = null;
		lastIdentityViewKey = null;
		lastAccountId = null;
		sessionActive = false;
		disconnectNotified = false;
		sessionClearedForTransition = false;
	};
}
