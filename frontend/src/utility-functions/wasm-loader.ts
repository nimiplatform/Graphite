import init from "/wrapper/pkg/graphite_wasm_wrapper";
import wasmBinaryUrl from "/wrapper/pkg/graphite_wasm_wrapper_bg.wasm?url";

// Initializes the editor's Wasm module safely across both relative (`--base=./`) Electron managed-web
// protocols and root-mounted web deployments.
export async function initWasm() {
	const resolvedUrl = new URL(wasmBinaryUrl, window.location.href).href;
	const rawResponse = await fetch(resolvedUrl);
	if (!rawResponse.ok) {
		throw new Error(`Failed to fetch Wasm binary (status ${rawResponse.status}): ${resolvedUrl}`);
	}

	const trackedResponse = __WASM_SIZE__ > 0 ? trackDownloadProgress()(rawResponse) : rawResponse;
	const contentType = rawResponse.headers.get("Content-Type") || "";

	// Streaming compilation requires `application/wasm`. If the host protocol omitted or varied the MIME type,
	// instantiate cleanly from the raw bytes instead of failing streaming validation.
	if (contentType.toLowerCase().includes("application/wasm")) {
		// eslint-disable-next-line camelcase
		return init({ module_or_path: trackedResponse });
	}

	const bytes = await trackedResponse.arrayBuffer();
	// eslint-disable-next-line camelcase
	return init({ module_or_path: bytes });
}

function trackDownloadProgress(): (response: Response) => Response {
	let loadedBytes = 0;
	document.body.style.setProperty("--loading-progress", "0");
	document.body.classList.add("loading-progress");

	return (response) => {
		if (!response.body) return response;

		const counter = new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				loadedBytes += chunk.byteLength;
				document.body.style.setProperty("--loading-progress", String(Math.min(loadedBytes / __WASM_SIZE__, 1)));
				controller.enqueue(chunk);
			},
		});
		return new Response(response.body.pipeThrough(counter), { status: response.status, statusText: response.statusText, headers: response.headers });
	};
}
