import { afterEach, describe, expect, it, vi } from "vitest";
import type { NimiShellElement } from "@nimiplatform/app-shell";
import {
	abortAllActiveNimiOperations,
	getActiveNimiOperationCount,
	registerActiveNimiOperation,
	startPassiveNimiLifecycleObserver,
} from "./runtime";

class MockShellTarget extends EventTarget {
	scope: unknown = { id: "active-scope" };
}

describe("Nimi passive lifecycle observer", () => {
	afterEach(() => {
		abortAllActiveNimiOperations();
	});

	it("aborts in-flight AI operations on transient disconnect while retaining Graphite state", async () => {
		const shell = new MockShellTarget();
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

		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: { scope: null, retained: true, reason: "transient" },
			}),
		);

		expect(cancelOp).toHaveBeenCalledTimes(1);
		expect(getActiveNimiOperationCount()).toBe(0);
		expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
		expect(onSessionCleared).not.toHaveBeenCalled();

		unregister();
		stop();
	});

	it("notifies session cleared only on explicit revocation or sign-out", async () => {
		const shell = new MockShellTarget();
		const onTransientDisconnect = vi.fn();
		const onSessionCleared = vi.fn();

		const stop = startPassiveNimiLifecycleObserver({
			onTransientDisconnect,
			onSessionCleared,
			resolveShell: async () => shell as unknown as NimiShellElement,
		});

		await Promise.resolve();

		shell.dispatchEvent(
			new CustomEvent("nimi:scope-change", {
				detail: { scope: null, retained: false, reason: "signed-out" },
			}),
		);

		expect(onSessionCleared).toHaveBeenCalledTimes(1);
		expect(onTransientDisconnect).not.toHaveBeenCalled();

		stop();
	});
});
