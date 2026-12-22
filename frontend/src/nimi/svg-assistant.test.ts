import { describe, expect, it, vi } from "vitest";
import { NIMI_CONNECTION_REQUIRED_REASON_CODE } from "@nimiplatform/app-shell";
import type { NimiLocalAppTextTurnEvent } from "@nimiplatform/sdk/app";
import {
	AI_ASSISTANT_MAX_TOKENS,
	deriveSvgFilename,
	extractAndSanitizeSvg,
	insertSvgIntoGraphite,
	streamSvgGeneration,
	type GraphiteSvgIngestTarget,
} from "./svg-assistant";
import { SLOT_DESIGN_ASSISTANT, type RequireRuntimeFn } from "./runtime";

describe("extractAndSanitizeSvg", () => {
	it("extracts fenced SVG and normalizes xmlns/viewBox/dimensions", () => {
		const raw = [
			"Here is your geometric badge:",
			"```svg",
			'<svg><rect x="20" y="20" width="100" height="100" fill="#65bbe5" /></svg>',
			"```",
		].join("\n");

		const svg = extractAndSanitizeSvg(raw);
		expect(svg).not.toBeNull();
		expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
		expect(svg).toContain('viewBox="0 0 600 600"');
		expect(svg).toContain('width="600"');
		expect(svg).toContain('height="600"');
		expect(svg).toContain('<rect x="20" y="20" width="100" height="100" fill="#65bbe5" />');
	});

	it("strips script tags, foreignObject, event handlers, and javascript URLs", () => {
		const raw =
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200" onload="alert(1)"><script>alert(2)</script><foreignObject><div>bad</div></foreignObject><a href="javascript:alert(3)"><circle cx="100" cy="100" r="40" onclick="evil()" fill="#fff"/></a></svg>';

		const svg = extractAndSanitizeSvg(raw);
		expect(svg).not.toBeNull();
		expect(svg).not.toContain("<script");
		expect(svg).not.toContain("foreignObject");
		expect(svg).not.toContain("onload");
		expect(svg).not.toContain("onclick");
		expect(svg).not.toContain("javascript:");
		expect(svg).toContain('<circle cx="100" cy="100" r="40"');
	});

	it("recovers cleanly when a streamed SVG is truncated before closing </svg>", () => {
		const truncated =
			'```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><g id="crest"><polygon points="300,80 500,480 100,480" fill="#65bbe5"/><circle cx="300" cy="220" r="45" fill="#e4bb72"/><path d="M100 400 L200';
		const svg = extractAndSanitizeSvg(truncated);
		expect(svg).not.toBeNull();
		expect(svg).toContain('<polygon points="300,80 500,480 100,480" fill="#65bbe5"/>');
		expect(svg).toContain('<circle cx="300" cy="220" r="45" fill="#e4bb72"/>');
		expect(svg).not.toContain('d="M100 400');
		expect(svg?.endsWith("</g></svg>")).toBe(true);
	});

	it("returns null when no SVG element is present", () => {
		expect(extractAndSanitizeSvg("Just plain prose without markup")).toBeNull();
		expect(extractAndSanitizeSvg("")).toBeNull();
	});
});

describe("insertSvgIntoGraphite", () => {
	it("dispatches UTF-8 SVG bytes via Graphite native ingestPicked Import action", () => {
		const ingestPicked = vi.fn();
		const target: GraphiteSvgIngestTarget = { ingestPicked };

		const filename = insertSvgIntoGraphite(
			target,
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600"><circle cx="300" cy="300" r="120" fill="#e4bb72"/></svg>',
			"Golden Sun Crest!",
		);

		expect(filename).toBe("golden-sun-crest.svg");
		expect(ingestPicked).toHaveBeenCalledTimes(1);
		const [name, mimeType, bytes, action] = ingestPicked.mock.calls[0];
		expect(name).toBe("golden-sun-crest.svg");
		expect(mimeType).toBe("image/svg+xml");
		expect(bytes).toBeInstanceOf(Uint8Array);
		expect(new TextDecoder().decode(bytes)).toContain('<circle cx="300" cy="300" r="120"');
		expect(action).toBe("Import");
	});

	it("derives clean fallback filename", () => {
		expect(deriveSvgFilename("   ")).toBe("ai-vector-artwork.svg");
	});
});

describe("streamSvgGeneration", () => {
	it("returns connection-required when Nimi runtime is unavailable", async () => {
		const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
			ok: false as const,
			reason: "disconnected" as const,
			reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
			prompted: true,
			slotId: SLOT_DESIGN_ASSISTANT,
		}));

		const outcome = await streamSvgGeneration({
			prompt: "Minimalist compass icon",
			requireRuntimeFn: mockRequire,
		});

		expect(outcome).toEqual({ status: "connection-required", prompted: true });
		expect(mockRequire).toHaveBeenCalledWith(
			expect.objectContaining({
				feature: "AI Vector Assistant",
				action: "ai",
				slotId: SLOT_DESIGN_ASSISTANT,
			}),
		);
	});

	it("streams SVG deltas with maxTokens 2048 and returns sanitized SVG", async () => {
		const events: NimiLocalAppTextTurnEvent[] = [
			{ type: "delta", text: '```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">' } as NimiLocalAppTextTurnEvent,
			{ type: "delta", text: '<polygon points="300,80 520,480 80,480" fill="#65bbe5" /></svg>\n```' } as NimiLocalAppTextTurnEvent,
			{ type: "completed" } as NimiLocalAppTextTurnEvent,
		];

		const streamTurn = vi.fn(async () => ({
			cancel: vi.fn(),
			async *[Symbol.asyncIterator]() {
				for (const event of events) {
					yield event;
				}
			},
		}));

		const controller = new AbortController();
		const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
			ok: true as const,
			scope: {
				signal: controller.signal,
				client: {
					ai: {
						text: { streamTurn },
					},
				},
			} as unknown as never,
		}));

		const deltas: string[] = [];
		const outcome = await streamSvgGeneration({
			prompt: "Geometric blue triangle",
			requireRuntimeFn: mockRequire,
			onDelta: (delta) => deltas.push(delta),
		});

		expect(streamTurn).toHaveBeenCalledWith(
			expect.objectContaining({
				selection: { slotId: SLOT_DESIGN_ASSISTANT },
				maxTokens: AI_ASSISTANT_MAX_TOKENS,
			}),
		);
		expect(AI_ASSISTANT_MAX_TOKENS).toBe(2048);
		expect(deltas).toHaveLength(2);
		expect(outcome.status).toBe("completed");
		if (outcome.status === "completed") {
			expect(outcome.svg).toContain('<polygon points="300,80 520,480 80,480" fill="#65bbe5" />');
		}
	});

	it("returns structured failed outcome when guardFn or streamTurn rejects", async () => {
		const failingGuard: RequireRuntimeFn = vi.fn(async () => {
			throw new Error("Shell bridge unreachable");
		});
		const guardOutcome = await streamSvgGeneration({
			prompt: "Minimalist compass",
			requireRuntimeFn: failingGuard,
		});
		expect(guardOutcome).toEqual({
			status: "failed",
			message: "Shell bridge unreachable",
		});

		const scopeController = new AbortController();
		const failingStreamTurn = vi.fn(async () => {
			throw new Error("Upstream model handshake timed out");
		});
		const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
			ok: true as const,
			scope: {
				signal: scopeController.signal,
				client: {
					ai: {
						text: { streamTurn: failingStreamTurn },
					},
				},
			} as unknown as never,
		}));

		const streamOutcome = await streamSvgGeneration({
			prompt: "Minimalist compass",
			requireRuntimeFn: mockRequire,
		});
		expect(streamOutcome).toEqual({
			status: "failed",
			message: "Upstream model handshake timed out",
		});
	});

	it("cancels stream immediately when aborted during streamTurn handshake", async () => {
		const userController = new AbortController();
		const scopeController = new AbortController();
		const cancel = vi.fn();
		let resolveHandshake!: (stream: {
			cancel: typeof cancel;
			[Symbol.asyncIterator]: () => AsyncGenerator<NimiLocalAppTextTurnEvent>;
		}) => void;

		const streamTurn = vi.fn(
			() =>
				new Promise<{
					cancel: typeof cancel;
					[Symbol.asyncIterator]: () => AsyncGenerator<NimiLocalAppTextTurnEvent>;
				}>((resolve) => {
					resolveHandshake = resolve;
				}),
		);

		const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
			ok: true as const,
			scope: {
				signal: scopeController.signal,
				client: {
					ai: {
						text: { streamTurn },
					},
				},
			} as unknown as never,
		}));

		const generationPromise = streamSvgGeneration({
			prompt: "Geometric starburst",
			signal: userController.signal,
			requireRuntimeFn: mockRequire,
		});

		// Wait for streamTurn handshake to be invoked, then abort before it resolves
		await vi.waitFor(() => expect(streamTurn).toHaveBeenCalledTimes(1));
		userController.abort();

		resolveHandshake({
			cancel,
			async *[Symbol.asyncIterator]() {
				yield { type: "delta", text: "<svg></svg>" } as NimiLocalAppTextTurnEvent;
			},
		});

		const outcome = await generationPromise;
		expect(outcome).toEqual({ status: "cancelled" });
		expect(cancel).toHaveBeenCalledTimes(1);
	});

	it("cancels stream immediately when scope.signal aborts during streamTurn handshake", async () => {
		const scopeController = new AbortController();
		const cancel = vi.fn();
		let resolveHandshake!: (stream: {
			cancel: typeof cancel;
			[Symbol.asyncIterator]: () => AsyncGenerator<NimiLocalAppTextTurnEvent>;
		}) => void;

		const streamTurn = vi.fn(
			() =>
				new Promise<{
					cancel: typeof cancel;
					[Symbol.asyncIterator]: () => AsyncGenerator<NimiLocalAppTextTurnEvent>;
				}>((resolve) => {
					resolveHandshake = resolve;
				}),
		);

		const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
			ok: true as const,
			scope: {
				signal: scopeController.signal,
				client: {
					ai: {
						text: { streamTurn },
					},
				},
			} as unknown as never,
		}));

		const generationPromise = streamSvgGeneration({
			prompt: "Geometric badge",
			requireRuntimeFn: mockRequire,
		});

		await vi.waitFor(() => expect(streamTurn).toHaveBeenCalledTimes(1));
		scopeController.abort();

		resolveHandshake({
			cancel,
			async *[Symbol.asyncIterator]() {
				yield { type: "delta", text: "<svg></svg>" } as NimiLocalAppTextTurnEvent;
			},
		});

		const outcome = await generationPromise;
		expect(outcome).toEqual({ status: "cancelled" });
		expect(cancel).toHaveBeenCalledTimes(1);
	});
});
