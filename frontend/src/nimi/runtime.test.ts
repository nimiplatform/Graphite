import { afterEach, describe, expect, it, vi } from "vitest";
import type { NimiShellElement, NimiShellSlotState } from "@nimiplatform/app-shell";
import {
	abortAllActiveNimiOperations,
	getActiveNimiOperationCount,
	isDesignAssistantSlotReady,
	isNimiSlotReady,
	registerActiveNimiOperation,
	SLOT_DESIGN_ASSISTANT,
	startPassiveNimiLifecycleObserver,
} from "./runtime";

class MockShellTarget extends EventTarget {
	scope: { viewKey: string } | null = { viewKey: "connection-1" };
	snapshot: {
		identity?:
			| { status: "signed-out" | "checking" | "unavailable" }
			| { status: "signed-in"; viewKey: string; user: { displayName: string; accountId?: string } | null };
		revoked: boolean;
		view: { viewKey: string; scope: unknown } | null;
	} = {
		identity: {
			status: "signed-in",
			viewKey: "identity-1",
			user: { displayName: "Alice", accountId: "acct-a" },
		},
		revoked: false,
		view: { viewKey: "web-1-1", scope: null },
	};
	private slots = new Map<string, NimiShellSlotState>();

	setSlot(slotId: string, state: NimiShellSlotState) {
		this.slots.set(slotId, state);
	}

	getSlotState(slotId: string): NimiShellSlotState | null {
		return this.slots.get(slotId) ?? null;
	}
}

describe("isDesignAssistantSlotReady", () => {
	it("uses @nimiplatform/app-shell isNimiSlotReady semantics", () => {
		const shell = new MockShellTarget();
		expect(isNimiSlotReady(null)).toBe(false);
		expect(isDesignAssistantSlotReady(shell as unknown as NimiShellElement)).toBe(false);

		shell.setSlot(SLOT_DESIGN_ASSISTANT, {
			slotId: SLOT_DESIGN_ASSISTANT,
			capabilityContract: "text.generate",
			label: "AI Vector Assistant",
			modelName: "gpt-4o-mini",
			source: "cloud",
			posture: "ready",
			ready: true,
		});
		expect(isDesignAssistantSlotReady(shell as unknown as NimiShellElement)).toBe(true);

		shell.setSlot(SLOT_DESIGN_ASSISTANT, {
			slotId: SLOT_DESIGN_ASSISTANT,
			capabilityContract: "text.generate",
			label: "AI Vector Assistant",
			modelName: "",
			source: "unset",
			posture: "unconfigured",
			ready: false,
		});
		expect(isDesignAssistantSlotReady(shell as unknown as NimiShellElement)).toBe(false);
	});
});

describe("Nimi passive lifecycle observer", () => {
	afterEach(() => {
		abortAllActiveNimiOperations();
	});

	it("prefers stable Hosted Web snapshot.view.viewKey over per-connection scope.viewKey across late attach, transient disconnect, and reconnect", async () => {
		const shell = new MockShellTarget();
		shell.scope = { viewKey: "connection-1" };
		shell.snapshot = {
			identity: {
				status: "signed-in",
				viewKey: "identity-1",
				user: { displayName: "Alice", accountId: "acct-a" },
			},
			revoked: false,
			view: { viewKey: "web-1-1", scope: shell.scope },
		};
		const onTransientDisconnect = vi.fn();
		const onSessionCleared = vi.fn();
		const cancelOp = vi.fn();

		const unregister = registerActiveNimiOperation(cancelOp);
		expect(getActiveNimiOperationCount()).toBe(1);

		const stop = startPassiveNimiLifecycleObserver({
			onTransientDisconnect,
			onSessionCleared,
			resolveShell: async () => shell as unknown as NimiShellElement,
		});

		await Promise.resolve();

		// Paired nimi:disconnected + nimi:scope-change emitted by <nimi-shell> for transient disconnect
		shell.scope = null;
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: { viewKey: "web-1-1", scope: null },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:disconnected", {
				detail: { manual: false, retained: true },
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: "web-1-1",
					retained: true,
					reason: "transient-disconnect",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);

		expect(cancelOp).toHaveBeenCalledTimes(1);
		expect(getActiveNimiOperationCount()).toBe(0);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
		expect(onSessionCleared).not.toHaveBeenCalled();

		// Same-account reconnect issues a new per-connection scope.viewKey ('connection-2') while keeping view 'web-1-1'
		shell.scope = { viewKey: "connection-2" };
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: { viewKey: "web-1-1", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					viewKey: "web-1-1",
					retained: true,
					reason: "connected",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);

		expect(onSessionCleared).not.toHaveBeenCalled();

		// Fallback without detail.viewKey must also prefer snapshot.view.viewKey ('web-1-1') over scope.viewKey ('connection-3')
		shell.scope = { viewKey: "connection-3" };
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: { viewKey: "web-1-1", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					retained: true,
					reason: "connected",
				},
			}),
		);
		expect(onSessionCleared).not.toHaveBeenCalled();

		unregister();
		stop();
	});

	it("observes revocation on ready after attaching to an unupgraded shell", async () => {
		const target = new EventTarget();
		const clear = vi.fn();
		const stop = startPassiveNimiLifecycleObserver({
			resolveShell: async () => target as NimiShellElement,
			onSessionCleared: clear,
		});
		await Promise.resolve();
		expect(clear).not.toHaveBeenCalled();
		const snapshot = { revoked: true, view: null, identity: { status: "signed-in" } };
		Object.assign(target, { snapshot });
		target.dispatchEvent(new CustomEvent("nimi:ready", { detail: { snapshot } }));
		expect(clear).toHaveBeenCalledTimes(1);
		stop();
	});

	it("clears revoked access on initial attach and on a later snapshot, preserving an unadmitted identity", async () => {
		const shell = new MockShellTarget();
		shell.scope = null;
		shell.snapshot = { ...shell.snapshot, view: null, revoked: true };
		const clear = vi.fn();
		const stop = startPassiveNimiLifecycleObserver({
			resolveShell: async () => shell as unknown as NimiShellElement,
			onSessionCleared: clear,
		});
		await Promise.resolve();
		expect(clear).toHaveBeenCalledTimes(1);
		for (const [revoked, count] of [[true, 1], [false, 1], [true, 2]] as const) {
			shell.snapshot = { ...shell.snapshot, revoked };
			shell.dispatchEvent(new CustomEvent("nimi:state-change", { detail: { snapshot: shell.snapshot } }));
			expect(clear).toHaveBeenCalledTimes(count);
		}
		stop();
	});

	it("deduplicates paired revoked and signed-out transitions and clears session state once", async () => {
		const shell = new MockShellTarget();
		const onTransientDisconnect = vi.fn();
		const onSessionCleared = vi.fn();

		const stop = startPassiveNimiLifecycleObserver({
			onTransientDisconnect,
			onSessionCleared,
			resolveShell: async () => shell as unknown as NimiShellElement,
		});

		await Promise.resolve();

		// Transient disconnect followed by explicit signed-out
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: "web-1-1",
					retained: true,
					reason: "transient-disconnect",
				},
			}),
		);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
		expect(onSessionCleared).not.toHaveBeenCalled();

		shell.scope = null;
		shell.snapshot = { identity: { status: "signed-out" }, view: null, revoked: false };
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: null,
					retained: false,
					reason: "signed-out",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);
		expect(onSessionCleared).toHaveBeenCalledTimes(1);

		// New session connects, then gets revoked with paired nimi:revoked + nimi:scope-change + nimi:state-change
		shell.scope = { viewKey: "connection-2" };
		shell.snapshot = {
			identity: {
				status: "signed-in",
				viewKey: "identity-2",
				user: { displayName: "Alice", accountId: "acct-a" },
			},
			revoked: false,
			view: { viewKey: "web-2-1", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					viewKey: "web-2-1",
					retained: false,
					reason: "connected",
				},
			}),
		);

		shell.scope = null;
		shell.snapshot = { identity: { status: "signed-out" }, view: null, revoked: true };
		shell.dispatchEvent(new CustomEvent("nimi:revoked", { detail: { reasonCode: "RUNTIME_CLIENT_SOURCE_PAUSED" } }));
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: null,
					retained: false,
					reason: "revoked",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);
		expect(onSessionCleared).toHaveBeenCalledTimes(2);

		stop();
	});

	it("handles manual-disconnect without stale viewKey on same-account reconnect and clears on subsequent signed-out via state-change", async () => {
		const shell = new MockShellTarget();
		const onTransientDisconnect = vi.fn();
		const onSessionCleared = vi.fn();
		const cancelOp = vi.fn();

		const unregister = registerActiveNimiOperation(cancelOp);
		const stop = startPassiveNimiLifecycleObserver({
			onTransientDisconnect,
			onSessionCleared,
			resolveShell: async () => shell as unknown as NimiShellElement,
		});

		await Promise.resolve();

		// Paired nimi:scope-change(manual-disconnect) + nimi:disconnected(manual: true) + nimi:state-change
		shell.scope = null;
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: null,
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: null,
					retained: false,
					reason: "manual-disconnect",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:disconnected", {
				detail: { manual: true, retained: false },
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);

		expect(cancelOp).toHaveBeenCalledTimes(1);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
		expect(onSessionCleared).not.toHaveBeenCalled();

		// Same account manually reconnects with a fresh Hosted Web viewKey ('web-1-2') -> must NOT clear session
		shell.scope = { viewKey: "connection-2" };
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: { viewKey: "web-1-2", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					viewKey: "web-1-2",
					retained: false,
					reason: "connected",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);
		expect(onSessionCleared).not.toHaveBeenCalled();

		// Manual disconnect again, followed by explicit sign-out (which emits only nimi:state-change)
		shell.scope = null;
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: null,
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: null,
					retained: false,
					reason: "manual-disconnect",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:disconnected", {
				detail: { manual: true, retained: false },
			}),
		);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(2);
		expect(onSessionCleared).not.toHaveBeenCalled();

		shell.snapshot = { identity: { status: "signed-out" }, view: null, revoked: false };
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);
		expect(onSessionCleared).toHaveBeenCalledTimes(1);

		unregister();
		stop();
	});

	it("clears previous account state once and aborts operations on cross-account viewKey switch", async () => {
		const shell = new MockShellTarget();
		const onTransientDisconnect = vi.fn();
		const onSessionCleared = vi.fn();
		const cancelOp = vi.fn();

		const unregister = registerActiveNimiOperation(cancelOp);
		const stop = startPassiveNimiLifecycleObserver({
			onTransientDisconnect,
			onSessionCleared,
			resolveShell: async () => shell as unknown as NimiShellElement,
		});

		await Promise.resolve();

		// Switch directly from web-1-1 (acct-a) to web-2-1 (acct-b)
		shell.scope = { viewKey: "connection-2" };
		shell.snapshot = {
			identity: {
				status: "signed-in",
				viewKey: "identity-2",
				user: { displayName: "Bob", accountId: "acct-b" },
			},
			revoked: false,
			view: { viewKey: "web-2-1", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					viewKey: "web-2-1",
					retained: false,
					reason: "connected",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);

		expect(cancelOp).toHaveBeenCalledTimes(1);
		expect(onSessionCleared).toHaveBeenCalledTimes(1);
		expect(onTransientDisconnect).not.toHaveBeenCalled();

		// Transient disconnect as acct-b followed by sign-in as acct-c must also clear once
		shell.scope = null;
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: { viewKey: "web-2-1", scope: null },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: "web-2-1",
					retained: true,
					reason: "transient-disconnect",
				},
			}),
		);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
		expect(onSessionCleared).toHaveBeenCalledTimes(1);

		shell.scope = { viewKey: "connection-3" };
		shell.snapshot = {
			identity: {
				status: "signed-in",
				viewKey: "identity-3",
				user: { displayName: "Carol", accountId: "acct-c" },
			},
			revoked: false,
			view: { viewKey: "web-3-1", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					viewKey: "web-3-1",
					retained: false,
					reason: "connected",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);
		expect(onSessionCleared).toHaveBeenCalledTimes(2);

		// Manual disconnect as acct-c followed by direct reconnect as acct-d must clear session once
		shell.scope = null;
		shell.snapshot = {
			identity: shell.snapshot.identity,
			revoked: false,
			view: null,
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: null,
					viewKey: null,
					retained: false,
					reason: "manual-disconnect",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:disconnected", {
				detail: { manual: true, retained: false },
			}),
		);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(2);
		expect(onSessionCleared).toHaveBeenCalledTimes(2);

		shell.scope = { viewKey: "connection-4" };
		shell.snapshot = {
			identity: {
				status: "signed-in",
				viewKey: "identity-4",
				user: { displayName: "Dave", accountId: "acct-d" },
			},
			revoked: false,
			view: { viewKey: "web-4-1", scope: shell.scope },
		};
		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: {
					scope: shell.scope,
					viewKey: "web-4-1",
					retained: false,
					reason: "connected",
				},
			}),
		);
		shell.dispatchEvent(
			new CustomEvent("nimi:state-change", {
				detail: { snapshot: shell.snapshot },
			}),
		);
		expect(onSessionCleared).toHaveBeenCalledTimes(3);

		unregister();
		stop();
	});
});
