<script lang="ts">
	import { getContext, onMount, onDestroy } from "svelte";
	import LayoutRow from "/src/components/layout/LayoutRow.svelte";
	import IconLabel from "/src/components/widgets/labels/IconLabel.svelte";
	import WidgetLayout from "/src/components/widgets/WidgetLayout.svelte";
	import type { AppWindowStore } from "/src/stores/app-window";
	import { enterFullscreen, exitFullscreen } from "/src/stores/fullscreen";
	import type { FullscreenStore } from "/src/stores/fullscreen";
	import type { TooltipStore } from "/src/stores/tooltip";
	import type { SubscriptionsRouter } from "/src/subscriptions-router";
	import { createLayout } from "/src/utility-functions/layout-state.svelte";
	import { patchLayout } from "/src/utility-functions/widgets";
	import { aiAssistantOpen } from "/src/nimi/store";
	import type { EditorWrapper } from "/wrapper/pkg/graphite_wasm_wrapper";

	const keyboardLockApiSupported = navigator.keyboard !== undefined && "lock" in navigator.keyboard;

	const editor = getContext<EditorWrapper>("editor");
	const subscriptions = getContext<SubscriptionsRouter>("subscriptions");
	const appWindow = getContext<AppWindowStore>("appWindow");
	const fullscreen = getContext<FullscreenStore>("fullscreen");
	const tooltip = getContext<TooltipStore>("tooltip");

	const menuBarLayout = createLayout();

	$: showFullscreenButton = $appWindow.platform === "Web" || $fullscreen.windowFullscreen || (import.meta.env.MODE === "native" && $appWindow.fullscreen);
	$: isFullscreen = import.meta.env.MODE === "native" ? $appWindow.fullscreen : $fullscreen.windowFullscreen;
	// On Mac, the menu bar height needs to be scaled by the inverse of the UI scale to fit its native window buttons
	$: height = $appWindow.platform === "Mac" ? 28 * (1 / $appWindow.uiScale) : 28;

	onMount(() => {
		subscriptions.subscribeLayoutUpdate("MenuBar", (data) => {
			patchLayout(menuBarLayout, data);
		});
	});

	onDestroy(() => {
		subscriptions.unsubscribeLayoutUpdate("MenuBar");
	});
</script>

<LayoutRow class="title-bar" styles={{ "--title-bar-height": height + "px" }}>
	<!-- Menu bar -->
	<LayoutRow class="menu-bar">
		{#if $appWindow.platform !== "Mac"}
			<WidgetLayout layout={menuBarLayout} layoutTarget="MenuBar" />
		{/if}
	</LayoutRow>
	<!-- Window frame -->
	<LayoutRow class="window-frame" on:mousedown={() => !isFullscreen && editor.appWindowDrag()} on:dblclick={() => !isFullscreen && editor.appWindowMaximize()} />
	<!-- On-demand AI Vector Assistant trigger -->
	<LayoutRow class="nimi-title-bar-actions">
		<button
			type="button"
			class="nimi-ai-trigger"
			class:active={$aiAssistantOpen}
			aria-pressed={$aiAssistantOpen}
			title="Open AI Vector Assistant"
			on:click={() => aiAssistantOpen.update((open) => !open)}
		>
			<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
				<path d="M8 1.5L9.6 5.9L14 7.5L9.6 9.1L8 13.5L6.4 9.1L2 7.5L6.4 5.9L8 1.5Z" fill="currentColor" />
			</svg>
			<span>AI Assistant</span>
		</button>
	</LayoutRow>
	<!-- Window buttons -->
	<LayoutRow class="window-buttons" classes={{ fullscreen: showFullscreenButton, windows: $appWindow.platform === "Windows", linux: $appWindow.platform === "Linux" }}>
		{#if $appWindow.platform !== "Mac"}
			{#if showFullscreenButton}
				<LayoutRow
					tooltipLabel={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
					tooltipDescription={$appWindow.platform === "Web" && keyboardLockApiSupported
						? "While fullscreen, keyboard shortcuts normally reserved by the browser become available."
						: undefined}
					tooltipShortcut={$tooltip.fullscreenShortcut}
					on:click={() => {
						if (import.meta.env.MODE === "native") editor.appWindowFullscreen();
						else ($fullscreen.windowFullscreen ? exitFullscreen : enterFullscreen)();
					}}
				>
					<IconLabel icon={isFullscreen ? "FullscreenExit" : "FullscreenEnter"} />
				</LayoutRow>
			{:else}
				<LayoutRow tooltipLabel="Minimize" on:click={() => editor.appWindowMinimize()}>
					<IconLabel icon="WindowButtonWinMinimize" />
				</LayoutRow>
				<LayoutRow tooltipLabel={$appWindow.maximized ? ($appWindow.platform === "Windows" ? "Restore Down" : "Unmaximize") : "Maximize"} on:click={() => editor.appWindowMaximize()}>
					<IconLabel icon={$appWindow.maximized ? "WindowButtonWinRestoreDown" : "WindowButtonWinMaximize"} />
				</LayoutRow>
				<LayoutRow tooltipLabel="Close" on:click={() => editor.appWindowClose()}>
					<IconLabel icon="WindowButtonWinClose" />
				</LayoutRow>
			{/if}
		{/if}
	</LayoutRow>
</LayoutRow>

<style lang="scss">
	.title-bar {
		flex: 0 0 auto;
		height: var(--height);
		--height: var(--title-bar-height);

		// Frameless PWA drag regions and left/right offsets for window controls, see:
		// https://web.dev/articles/window-controls-overlay
		@media not (display-mode: fullscreen) {
			--height: env(titlebar-area-height, var(--title-bar-height));

			> .layout-row {
				&.window-frame {
					-webkit-app-region: drag;
					// app-region: drag; // TODO: Uncomment this when SCSS doesn't consider it an unknown property, which produces a warning that CI treats as a failure
				}

				&:first-child {
					margin-left: env(titlebar-area-x, 0);
				}

				&:last-child {
					margin-right: calc(100% - env(titlebar-area-width, 100%) - env(titlebar-area-x, 0px));
				}
			}
		}

		> .layout-row {
			flex: 0 0 auto;

			> .widget-span {
				--row-height: var(--height);

				> * {
					--widget-height: var(--height);
				}
			}

			&.window-frame {
				flex: 1 1 100%;
			}

			.text-button {
				height: 100%;
			}
		}

		.nimi-title-bar-actions {
			align-items: center;
			padding: 0 4px;
			-webkit-app-region: no-drag;
		}

		.nimi-ai-trigger {
			display: inline-flex;
			align-items: center;
			gap: 5px;
			height: 22px;
			padding: 0 8px;
			border: 1px solid transparent;
			border-radius: 3px;
			background: transparent;
			color: var(--color-e-nearwhite);
			font-size: 12px;
			line-height: 1;
			cursor: pointer;

			svg {
				color: var(--color-data-vector);
			}

			&:hover {
				background: var(--color-5-dullgray);
				color: var(--color-f-white);
			}

			&.active {
				background: var(--color-4-dimgray);
				border-color: var(--color-6-lowergray);
				color: var(--color-f-white);
			}
		}

		.window-buttons {
			> .layout-row {
				flex: 0 0 auto;
				align-items: center;

				svg {
					fill: var(--color-e-nearwhite);
				}

				&:hover {
					background: var(--color-6-lowergray);

					svg {
						fill: var(--color-f-white);
					}
				}
			}

			&.fullscreen > .layout-row {
				padding: 0 8px;
			}

			&.windows:not(.fullscreen) > .layout-row {
				padding: 0 17px;

				&:hover {
					background: #2d2d2d;
				}

				&:last-of-type:hover {
					background: #c42b1c;
				}
			}

			&.linux:not(.fullscreen) > .layout-row {
				padding: 0 12px;

				&:hover {
					border-radius: 2px;
				}
			}
		}
	}

	// paddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpaddingpadding
</style>
