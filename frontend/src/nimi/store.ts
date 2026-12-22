import { writable } from "svelte/store";

export const aiAssistantOpen = writable(false);
export const nimiSessionResetEpoch = writable(0);

export function notifyNimiSessionCleared(): void {
	nimiSessionResetEpoch.update((epoch) => epoch + 1);
}
