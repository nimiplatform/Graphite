import type {
	NimiLocalAppTextMessage,
	NimiLocalAppTextTurnEvent,
} from "@nimiplatform/sdk/app";
import {
	guardNimiRuntime,
	isNimiConnectionRequiredResult,
	registerActiveNimiOperation,
	SLOT_DESIGN_ASSISTANT,
	type RequireRuntimeFn,
} from "./runtime";

export const AI_ASSISTANT_MAX_TOKENS = 2048;

export const EXAMPLE_VECTOR_PROMPTS: readonly { readonly label: string; readonly prompt: string }[] = [
	{
		label: "Mountain Crest Emblem",
		prompt: "Minimalist geometric Nordic mountain crest emblem with a golden rising sun, layered peaks, and crisp hexagonal badge border",
	},
	{
		label: "Art Deco Sunburst",
		prompt: "Art Deco geometric sunburst motif with symmetrical concentric rays, diamond accents, and teal and gold vector shapes",
	},
	{
		label: "Isometric Circuit Badge",
		prompt: "Clean isometric hexagonal microchip icon with glowing cyan circuit traces, node dots, and dark slate facets",
	},
];

export type StreamSvgGenerationOutcome =
	| {
			readonly status: "completed";
			readonly svg: string;
			readonly rawText: string;
	  }
	| { readonly status: "connection-required"; readonly prompted: boolean }
	| { readonly status: "cancelled" }
	| { readonly status: "failed"; readonly message: string };

export interface GraphiteSvgIngestTarget {
	ingestPicked(name: string, mimeType: string, data: Uint8Array, action: "Import" | "Paste"): void;
}

export function buildSvgAssistantMessages(prompt: string): NimiLocalAppTextMessage[] {
	return [
		{
			role: "system",
			text: [
				"You are an expert vector graphics illustrator creating clean SVG artwork to be imported directly into Graphite (a procedural vector & node-graph editor).",
				"Output ONLY a single self-contained SVG document with NO surrounding prose, NO XML comments, and NO markdown unless fenced as ```svg.",
				'Start immediately with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600"> and end with </svg>.',
				"Keep the SVG compact and well within budget (10 to 22 clean geometric elements, integer coordinates, compact attributes) so the full document including </svg> always completes cleanly.",
				"Use clean vector primitives (<path>, <circle>, <ellipse>, <rect>, <polygon>, <polyline>, <line>, <g>, <defs>, <linearGradient>, <radialGradient>).",
				"Never include <script>, event handlers, foreignObject, external images, or external font URLs.",
				"Ensure strong composition, balanced negative space, cohesive colors, and clean closed shapes suitable for editing in Graphite.",
			].join("\n"),
		},
		{
			role: "user",
			text: `Create a clean, concise vector SVG illustration for:\n${prompt.trim()}`,
		},
	];
}

/**
 * Extracts and sanitizes a standalone `<svg>...</svg>` document from raw model output,
 * ensuring valid `xmlns`, `viewBox`, `width`, and `height` for Graphite's `usvg` importer.
 */
export function extractAndSanitizeSvg(rawText: string): string | null {
	const trimmed = rawText.trim();
	if (!trimmed) return null;

	const candidates: string[] = [];

	// Prefer fenced ```svg or ```xml blocks first
	const fenceRegex = /```(?:svg|xml|html)?\s*([\s\S]*?)```/gi;
	for (const match of trimmed.matchAll(fenceRegex)) {
		const block = (match[1] ?? "").trim();
		if (block.toLowerCase().includes("<svg")) {
			candidates.push(block);
		}
	}
	candidates.push(trimmed);

	let extracted: string | null = null;
	for (const candidate of candidates) {
		const svgMatch = candidate.match(/<svg\b[\s\S]*?<\/svg>/i);
		if (svgMatch) {
			extracted = svgMatch[0].trim();
			break;
		}
	}

	// Graceful recovery if a streaming model hit the token cap after emitting complete vector elements
	if (!extracted) {
		const openMatch = trimmed.match(/<svg\b[^>]*>[\s\S]*/i);
		if (openMatch) {
			let partial = openMatch[0].replace(/```[\s\S]*$/, "");
			const lastCompleteTag = partial.lastIndexOf(">");
			if (lastCompleteTag > 0) {
				partial = partial.slice(0, lastCompleteTag + 1);
				const hasDrawablePrimitive = /<(?:path|circle|ellipse|rect|polygon|polyline|line)\b[^>]*>/i.test(partial);
				if (hasDrawablePrimitive) {
					const openDefs = (partial.match(/<defs\b[^>]*>/gi) || []).length - (partial.match(/<\/defs>/gi) || []).length;
					for (let i = 0; i < Math.max(0, openDefs); i += 1) partial += "</defs>";
					const openGroups = (partial.match(/<g\b[^>]*>/gi) || []).length - (partial.match(/<\/g>/gi) || []).length;
					for (let i = 0; i < Math.max(0, openGroups); i += 1) partial += "</g>";
					extracted = `${partial}</svg>`;
				}
			}
		}
	}

	if (!extracted) return null;

	// Strip active script/foreignObject elements and inline event handlers / javascript: URLs
	let sanitized = extracted
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, "")
		.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
		.replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");

	// Normalize the root <svg ...> opening tag for Graphite's usvg importer
	sanitized = sanitized.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
		let nextAttrs = attrs;
		if (!/\bxmlns\s*=/i.test(nextAttrs)) {
			nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
		}
		if (!/\bviewBox\s*=/i.test(nextAttrs)) {
			nextAttrs += ' viewBox="0 0 600 600"';
		}
		if (!/\bwidth\s*=/i.test(nextAttrs)) {
			nextAttrs += ' width="600"';
		}
		if (!/\bheight\s*=/i.test(nextAttrs)) {
			nextAttrs += ' height="600"';
		}
		return `<svg${nextAttrs}>`;
	});

	return sanitized;
}

export function deriveSvgFilename(prompt: string): string {
	const slug = prompt
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40);
	return `${slug || "ai-vector-artwork"}.svg`;
}

/**
 * Inserts sanitized SVG vector markup directly into the live Rust/WASM Graphite editor
 * using Graphite's native file ingestion pipeline (`IngestAction::Import`).
 */
export function insertSvgIntoGraphite(
	editor: GraphiteSvgIngestTarget,
	svgMarkup: string,
	prompt = "",
): string {
	const cleanSvg = extractAndSanitizeSvg(svgMarkup);
	if (!cleanSvg) {
		throw new Error("No valid SVG markup available to insert into Graphite.");
	}
	const filename = deriveSvgFilename(prompt);
	const bytes = new TextEncoder().encode(cleanSvg);
	editor.ingestPicked(filename, "image/svg+xml", bytes, "Import");
	return filename;
}

export async function streamSvgGeneration(options: {
	readonly prompt: string;
	readonly signal?: AbortSignal;
	readonly onDelta?: (delta: string, accumulated: string) => void;
	readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<StreamSvgGenerationOutcome> {
	const prompt = options.prompt.trim();
	if (!prompt) {
		return {
			status: "failed",
			message: "Describe the vector graphic or motif you want to generate.",
		};
	}

	const guardFn = options.requireRuntimeFn ?? guardNimiRuntime;
	let fullText = "";
	let aborted = false;
	let streamCancelled = false;
	let activeStream: { cancel(): void | Promise<void> } | null = null;
	let scopeSignal: AbortSignal | null = null;
	let unregister: (() => void) | null = null;

	const isAborted = (): boolean =>
		aborted || Boolean(options.signal?.aborted) || Boolean(scopeSignal?.aborted);

	const cancelStreamOnce = (stream: { cancel(): void | Promise<void> } | null) => {
		if (!stream || streamCancelled) return;
		streamCancelled = true;
		void Promise.resolve(stream.cancel()).catch(() => undefined);
	};

	const cancelActiveOperation = () => {
		aborted = true;
		cancelStreamOnce(activeStream);
	};

	try {
		if (isAborted()) {
			return { status: "cancelled" };
		}

		const runtime = await guardFn({
			feature: "AI Vector Assistant",
			action: "ai",
			slotId: SLOT_DESIGN_ASSISTANT,
			...(options.signal ? { signal: options.signal } : {}),
		});

		if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
			return {
				status: "connection-required",
				prompted: isNimiConnectionRequiredResult(runtime) ? runtime.prompted : false,
			};
		}

		const { scope } = runtime;
		scopeSignal = scope.signal;
		if (isAborted()) {
			return { status: "cancelled" };
		}

		unregister = registerActiveNimiOperation(cancelActiveOperation);
		options.signal?.addEventListener("abort", cancelActiveOperation, { once: true });
		scopeSignal.addEventListener("abort", cancelActiveOperation, { once: true });

		const messages = buildSvgAssistantMessages(prompt);
		const stream = await scope.client.ai.text.streamTurn({
			selection: { slotId: SLOT_DESIGN_ASSISTANT },
			messages,
			maxTokens: AI_ASSISTANT_MAX_TOKENS,
		});
		activeStream = stream;

		if (isAborted()) {
			cancelStreamOnce(stream);
			return { status: "cancelled" };
		}

		for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
			if (isAborted()) {
				cancelStreamOnce(stream);
				return { status: "cancelled" };
			}
			if (event.type === "delta" && event.text) {
				fullText += event.text;
				options.onDelta?.(event.text, fullText);
			} else if (event.type === "failed") {
				const hint = event.actionHint ? ` (${event.actionHint})` : "";
				return {
					status: "failed",
					message: `${event.reasonCode || "SVG generation failed"}${hint}`,
				};
			} else if (event.type === "completed") {
				break;
			}
		}

		if (isAborted()) {
			return { status: "cancelled" };
		}

		const svg = extractAndSanitizeSvg(fullText);
		if (!svg) {
			return {
				status: "failed",
				message: "The model response did not contain a valid <svg> document. Try refining your description.",
			};
		}

		return { status: "completed", svg, rawText: fullText };
	} catch (error) {
		if (isAborted()) {
			return { status: "cancelled" };
		}
		return {
			status: "failed",
			message: error instanceof Error ? error.message : String(error),
		};
	} finally {
		unregister?.();
		options.signal?.removeEventListener("abort", cancelActiveOperation);
		scopeSignal?.removeEventListener("abort", cancelActiveOperation);
	}
}
