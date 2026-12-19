import type { SvelteHTMLElements } from "svelte/elements";

declare module "svelte/elements" {
	interface SvelteHTMLElements {
		"nimi-shell": SvelteHTMLElements["div"];
		"nimi-model-pill": SvelteHTMLElements["div"] & {
			"slot-id"?: string;
		};
	}
}
