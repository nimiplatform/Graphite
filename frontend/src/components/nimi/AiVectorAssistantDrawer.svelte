<script lang="ts">
	import { getContext, onDestroy } from "svelte";
	import { aiAssistantOpen, nimiSessionResetEpoch } from "/src/nimi/store";
	import {
		EXAMPLE_VECTOR_PROMPTS,
		insertSvgIntoGraphite,
		streamSvgGeneration,
	} from "/src/nimi/svg-assistant";
	import type { EditorWrapper } from "/wrapper/pkg/graphite_wasm_wrapper";

	const editor = getContext<EditorWrapper>("editor");

	let prompt = $state("");
	let streaming = $state(false);
	let streamedChars = $state(0);
	let generatedSvg = $state<string | null>(null);
	let previewUrl = $state<string | null>(null);
	let showSource = $state(false);
	let statusNote = $state<string | null>(null);
	let errorNote = $state<string | null>(null);
	let abortController: AbortController | null = null;
	let lastSessionResetEpoch: number | null = null;

	const unsubscribeSessionReset = nimiSessionResetEpoch.subscribe((epoch) => {
		if (lastSessionResetEpoch === null) {
			lastSessionResetEpoch = epoch;
			return;
		}
		if (epoch !== lastSessionResetEpoch) {
			lastSessionResetEpoch = epoch;
			abortController?.abort();
			abortController = null;
			streaming = false;
			streamedChars = 0;
			setSvgResult(null);
			showSource = false;
			statusNote = null;
			errorNote = null;
		}
	});

	function revokePreview() {
		if (previewUrl) {
			URL.revokeObjectURL(previewUrl);
			previewUrl = null;
		}
	}

	function setSvgResult(svg: string | null) {
		revokePreview();
		generatedSvg = svg;
		if (svg) {
			const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
			previewUrl = URL.createObjectURL(blob);
		}
	}

	function closeDrawer() {
		aiAssistantOpen.set(false);
	}

	function stopGeneration() {
		abortController?.abort();
	}

	async function handleGenerate() {
		if (streaming) return;
		errorNote = null;
		statusNote = null;
		streamedChars = 0;

		const controller = new AbortController();
		const startSessionEpoch = lastSessionResetEpoch;
		abortController = controller;
		streaming = true;

		try {
			const outcome = await streamSvgGeneration({
				prompt,
				signal: controller.signal,
				onDelta: (_delta, accumulated) => {
					if (abortController === controller && lastSessionResetEpoch === startSessionEpoch) {
						streamedChars = accumulated.length;
					}
				},
			});

			if (lastSessionResetEpoch !== startSessionEpoch) {
				return;
			}

			if (outcome.status === "completed") {
				setSvgResult(outcome.svg);
				statusNote = "SVG ready. Insert into the active Graphite canvas or refine your prompt.";
			} else if (outcome.status === "connection-required") {
				statusNote = outcome.prompted
					? null
					: "Connect Nimi Runtime and pick a model for design_assistant in Nimi Center to generate SVG.";
			} else if (outcome.status === "cancelled") {
				statusNote = "Generation stopped.";
			} else {
				errorNote = outcome.message;
			}
		} catch (error) {
			if (lastSessionResetEpoch === startSessionEpoch && !controller.signal.aborted) {
				errorNote = error instanceof Error ? error.message : String(error);
			}
		} finally {
			if (abortController === controller) {
				streaming = false;
				abortController = null;
			}
		}
	}

	function handleInsertIntoCanvas() {
		if (!generatedSvg) return;
		errorNote = null;
		statusNote = null;
		if (!editor || typeof editor.ingestPicked !== "function") {
			errorNote = "Graphite editor is not ready to insert SVG layers yet.";
			return;
		}
		try {
			const filename = insertSvgIntoGraphite(editor, generatedSvg, prompt);
			statusNote = `Inserted ${filename} as editable vector layers in Graphite.`;
			if (
				typeof document !== "undefined" &&
				document.activeElement instanceof HTMLElement &&
				document.activeElement.closest("[data-nimi-overlay]")
			) {
				document.activeElement.blur();
			}
		} catch (error) {
			statusNote = null;
			errorNote = error instanceof Error ? error.message : String(error);
		}
	}

	function applyExample(examplePrompt: string) {
		prompt = examplePrompt;
		errorNote = null;
	}

	onDestroy(() => {
		unsubscribeSessionReset();
		abortController?.abort();
		revokePreview();
	});
</script>

<aside class="nimi-ai-drawer" data-nimi-overlay aria-label="AI Vector Assistant">
	<header class="nimi-ai-drawer-header">
		<div class="nimi-ai-drawer-title">
			<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
				<path
					d="M8 1.5L9.6 5.9L14 7.5L9.6 9.1L8 13.5L6.4 9.1L2 7.5L6.4 5.9L8 1.5Z"
					fill="currentColor"
				/>
			</svg>
			<span>AI Vector Assistant</span>
		</div>
		<button class="nimi-ai-close-btn" type="button" aria-label="Close AI Vector Assistant" onclick={closeDrawer}>
			×
		</button>
	</header>

	<div class="nimi-ai-drawer-body">
		<div class="nimi-ai-model-row">
			<span class="nimi-ai-field-label">Model</span>
			<nimi-model-pill slot-id="design_assistant"></nimi-model-pill>
		</div>

		<label class="nimi-ai-field-label" for="nimi-ai-prompt-input">Describe a vector graphic, logo, or geometric motif</label>
		<textarea
			id="nimi-ai-prompt-input"
			class="nimi-ai-prompt-input"
			rows="4"
			placeholder="e.g. Minimalist geometric owl crest emblem with concentric golden rings and clean dark blue wings..."
			bind:value={prompt}
			disabled={streaming}
		></textarea>

		<div class="nimi-ai-examples">
			{#each EXAMPLE_VECTOR_PROMPTS as example}
				<button
					type="button"
					class="nimi-ai-chip"
					disabled={streaming}
					onclick={() => applyExample(example.prompt)}
				>
					{example.label}
				</button>
			{/each}
		</div>

		<div class="nimi-ai-actions">
			{#if streaming}
				<button type="button" class="nimi-ai-btn nimi-ai-btn-secondary" onclick={stopGeneration}>
					Stop ({streamedChars} chars)
				</button>
			{:else}
				<button
					type="button"
					class="nimi-ai-btn nimi-ai-btn-primary"
					disabled={!prompt.trim()}
					onclick={handleGenerate}
				>
					Generate SVG
				</button>
			{/if}
		</div>

		{#if errorNote}
			<div class="nimi-ai-alert nimi-ai-alert-error" role="alert">{errorNote}</div>
		{/if}
		{#if statusNote}
			<div class="nimi-ai-alert nimi-ai-alert-info" role="status">{statusNote}</div>
		{/if}

		{#if generatedSvg && previewUrl}
			<div class="nimi-ai-preview-section">
				<div class="nimi-ai-preview-header">
					<span class="nimi-ai-field-label">Vector Preview</span>
					<button
						type="button"
						class="nimi-ai-link-btn"
						onclick={() => (showSource = !showSource)}
					>
						{showSource ? "Hide SVG" : "Inspect SVG"}
					</button>
				</div>
				<div class="nimi-ai-preview-stage">
					<img src={previewUrl} alt="Generated SVG vector preview" />
				</div>
				{#if showSource}
					<pre class="nimi-ai-source-code">{generatedSvg}</pre>
				{/if}
				<button
					type="button"
					class="nimi-ai-btn nimi-ai-btn-insert"
					onclick={handleInsertIntoCanvas}
				>
					Insert SVG into Graphite Canvas
				</button>
			</div>
		{/if}
	</div>
</aside>

<style lang="scss">
	.nimi-ai-drawer {
		position: fixed;
		top: 32px;
		right: 8px;
		bottom: 30px;
		width: 340px;
		max-width: calc(100vw - 16px);
		z-index: 40;
		display: flex;
		flex-direction: column;
		background: var(--color-2-mildblack);
		border: 1px solid var(--color-5-dullgray);
		border-radius: 4px;
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
		color: var(--color-e-nearwhite);
		user-select: text;
	}

	.nimi-ai-drawer-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 10px;
		background: var(--color-3-darkgray);
		border-bottom: 1px solid var(--color-4-dimgray);
		border-radius: 4px 4px 0 0;
		flex: 0 0 auto;
	}

	.nimi-ai-drawer-title {
		display: flex;
		align-items: center;
		gap: 6px;
		font-weight: 700;
		font-size: 13px;
		color: var(--color-f-white);

		svg {
			color: var(--color-data-vector);
		}
	}

	.nimi-ai-close-btn {
		border: none;
		background: transparent;
		color: var(--color-b-lightgray);
		font-size: 18px;
		line-height: 1;
		width: 22px;
		height: 22px;
		border-radius: 3px;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;

		&:hover {
			background: var(--color-5-dullgray);
			color: var(--color-f-white);
		}
	}

	.nimi-ai-drawer-body {
		flex: 1 1 auto;
		overflow-y: auto;
		padding: 12px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.nimi-ai-model-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 8px;
		background: var(--color-3-darkgray);
		border: 1px solid var(--color-4-dimgray);
		border-radius: 3px;
	}

	.nimi-ai-field-label {
		font-size: 12px;
		color: var(--color-b-lightgray);
		line-height: 1.3;
	}

	.nimi-ai-prompt-input {
		width: 100%;
		box-sizing: border-box;
		padding: 8px;
		background: var(--color-1-nearblack);
		border: 1px solid var(--color-5-dullgray);
		border-radius: 3px;
		color: var(--color-e-nearwhite);
		font-size: 13px;
		line-height: 1.4;
		resize: vertical;
		min-height: 76px;
		user-select: text;

		&:focus {
			border-color: var(--color-data-vector);
			outline: none;
		}
	}

	.nimi-ai-examples {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.nimi-ai-chip {
		border: 1px solid var(--color-5-dullgray);
		background: var(--color-3-darkgray);
		color: var(--color-d-mildwhite);
		font-size: 11px;
		padding: 4px 8px;
		border-radius: 3px;
		cursor: pointer;

		&:hover:not(:disabled) {
			background: var(--color-4-dimgray);
			border-color: var(--color-7-middlegray);
			color: var(--color-f-white);
		}

		&:disabled {
			opacity: 0.5;
			cursor: default;
		}
	}

	.nimi-ai-actions {
		display: flex;
		gap: 8px;
	}

	.nimi-ai-btn {
		flex: 1 1 auto;
		border: none;
		border-radius: 3px;
		padding: 8px 12px;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
		line-height: 1.2;

		&:disabled {
			opacity: 0.45;
			cursor: default;
		}
	}

	.nimi-ai-btn-primary {
		background: var(--color-data-vector);
		color: var(--color-1-nearblack);

		&:hover:not(:disabled) {
			filter: brightness(1.08);
		}
	}

	.nimi-ai-btn-secondary {
		background: var(--color-4-dimgray);
		color: var(--color-f-white);

		&:hover:not(:disabled) {
			background: var(--color-5-dullgray);
		}
	}

	.nimi-ai-btn-insert {
		width: 100%;
		background: var(--color-data-graphic);
		color: var(--color-1-nearblack);

		&:hover:not(:disabled) {
			filter: brightness(1.08);
		}
	}

	.nimi-ai-alert {
		padding: 8px 10px;
		border-radius: 3px;
		font-size: 12px;
		line-height: 1.4;
	}

	.nimi-ai-alert-info {
		background: var(--color-3-darkgray);
		border: 1px solid var(--color-5-dullgray);
		color: var(--color-d-mildwhite);
	}

	.nimi-ai-alert-error {
		background: rgba(214, 83, 110, 0.16);
		border: 1px solid var(--color-error-red);
		color: var(--color-f-white);
	}

	.nimi-ai-preview-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-top: 4px;
		border-top: 1px solid var(--color-4-dimgray);
	}

	.nimi-ai-preview-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.nimi-ai-link-btn {
		border: none;
		background: transparent;
		color: var(--color-data-vector);
		font-size: 12px;
		cursor: pointer;
		padding: 2px 4px;

		&:hover {
			text-decoration: underline;
		}
	}

	.nimi-ai-preview-stage {
		background: #181818;
		border: 1px solid var(--color-4-dimgray);
		border-radius: 3px;
		padding: 12px;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 160px;

		img {
			max-width: 100%;
			max-height: 220px;
			object-fit: contain;
		}
	}

	.nimi-ai-source-code {
		margin: 0;
		padding: 8px;
		background: var(--color-1-nearblack);
		border: 1px solid var(--color-4-dimgray);
		border-radius: 3px;
		font-family: "Source Code Pro", monospace;
		font-size: 11px;
		line-height: 1.35;
		max-height: 160px;
		overflow: auto;
		white-space: pre-wrap;
		word-break: break-all;
		color: var(--color-c-brightgray);
	}
</style>
