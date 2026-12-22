import { cpSync, existsSync, readFileSync, statSync } from "fs";
import path from "path";
import { nimiAppVitePlugin } from "@nimiplatform/app-tools/vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, normalizePath } from "vite";
import type { PluginOption } from "vite";

const projectRootDir = path.resolve(import.meta.dirname);
const repoRootDir = path.resolve(projectRootDir, "..");

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
	const isWebRelease = mode === "web-release";
	const isWebCarrier = mode === "web" || isWebRelease || process.env.NIMI_APP_CARRIER === "web";
	const outDir = path.resolve(repoRootDir, isWebCarrier ? "dist-web" : "dist/renderer");

	return {
		base: isWebCarrier ? "/" : "./",
		plugins: [
			nimiAppVitePlugin({
				root: repoRootDir,
				...(isWebRelease ? { release: true } : {}),
				...(isWebCarrier ? { env: { NIMI_APP_CARRIER: "web" } } : {}),
			}),
			svelteGlobalStyles(),
			webkitUserSelectPrefix(),
			svelte(),
			wasmEditorReload(),
			staticAssets(),
			mode !== "native" && wasmSize(),
		],
		// Single-file Wasm bundle (upstream Cloudflare splitting & service-worker plugins are omitted for Nimi carriers)
		define: { __WASM_SIZE__: "0", __WASM_PART_COUNT__: "1" },
		resolve: {
			alias: [
				...(mode === "native" ? [{ find: /^\/wrapper\/pkg\//, replacement: "/wrapper/pkg-native/" }] : []),
				{ find: /\/..\/branding\/(.*\.svg)/, replacement: path.resolve(projectRootDir, "../branding", "$1?raw") },
			],
		},
		build: {
			outDir,
			emptyOutDir: true,
			...(isWebRelease ? { sourcemap: false } : {}),
		},
		server: {
			port: 4492,
			host: "127.0.0.1",
			strictPort: true,
			fs: {
				allow: [repoRootDir],
			},
		},
	};
});

// Wraps the content of every `<style lang="scss">...</style>` block in Svelte components with `:global { ... }` to work around Svelte's unwanted scoped styles
function svelteGlobalStyles(): PluginOption {
	return {
		name: "svelte-global-styles",
		enforce: "pre",
		transform(code, id) {
			if (!id.endsWith(".svelte")) return;

			return code.replace(/<style(?=\s|>)([^>]*)>(.*?)<\/style>/gs, (_, attrs, content) => `<style${attrs}>\n:global {\n${content}\n}\n</style>`);
		},
	};
}

// Adds the `-webkit-user-select` prefix alongside every `user-select` declaration in Svelte component styles (still required by Safari). Remove when Safari ships the unprefixed version.
// WebKit tracking issue:
//   https://bugs.webkit.org/show_bug.cgi?id=208677
// Included in Interop 2026:
//   https://webkit.org/blog/17818/announcing-interop-2026/#web-compat
//   https://github.com/web-platform-tests/interop/issues/1000#issuecomment-3892214470
// Web platform test for WebKit implementation status:
//   https://wpt.fyi/results/css/css-ui/parsing/user-select-computed.html?label=master&label=experimental&aligned&view=interop&q=label%3Ainterop-2026-webcompat
function webkitUserSelectPrefix(): PluginOption {
	return {
		name: "webkit-user-select-prefix",
		enforce: "pre",
		transform(code, id) {
			if (!id.endsWith(".svelte")) return;

			return code.replace(/<style(?=\s|>)([^>]*)>(.*?)<\/style>/gs, (_, attrs, content) => {
				// The lookbehind requires a property boundary on the left, so it skips `-webkit-`/`-moz-` prefixes, `--custom` properties, and `$scss-variables`.
				// Excluding newlines/braces from the value stops a `user-select` mentioned in a comment from swallowing the following declarations.
				const prefixed = content.replace(/(?<![\w$-])user-select\s*:\s*([^;{}\r\n]+);/g, "-webkit-user-select: $1; user-select: $1;");
				return `<style${attrs}>${prefixed}</style>`;
			});
		},
	};
}

// Reloads the page instead of hot-updating `App.svelte` for changes to it or the Wasm it loads, since the Wasm editor can't be set up a second time
function wasmEditorReload(): PluginOption {
	const wasmPackageDir = normalizePath(path.resolve(projectRootDir, "wrapper/pkg")) + "/";
	const wasmGluePath = `${wasmPackageDir}graphite_wasm_wrapper.js`;
	const wasmSetupPaths = ["src/App.svelte", "src/utility-functions/wasm-loader.ts"].map((file) => normalizePath(path.resolve(projectRootDir, file)));

	return {
		name: "wasm-editor-reload",
		hotUpdate({ file }) {
			if (this.environment.name !== "client") return;

			if (wasmSetupPaths.includes(file)) {
				this.environment.hot.send({ type: "full-reload" });
				return [];
			}

			if (!file.startsWith(wasmPackageDir)) return;

			// wasm-bindgen writes the JS glue after the Wasm binary, so its change means the whole package is ready to load
			if (file === wasmGluePath) this.environment.hot.send({ type: "full-reload" });

			// Skip the default hot update for every file in the package
			return [];
		},
	};
}

function staticAssets(): PluginOption {
	const STATIC_ASSET_DIRS: { source: string; urlPrefix: string }[] = [
		{ source: "../demo-artwork", urlPrefix: "/demo-artwork" },
		{ source: "../branding/favicons", urlPrefix: "" },
	];

	// MIME types for all file extensions found in the static asset directories
	const MIME_TYPES: Record<string, string> = {
		".graphite": "application/json",
		".ico": "image/x-icon",
		".png": "image/png",
		".svg": "image/svg+xml",
		".webmanifest": "application/manifest+json",
		".xml": "application/xml",
	};

	return {
		name: "static-assets",
		// Dev: serve files from the listed directories via middleware
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (!req.url) return next();
				const urlPath = decodeURIComponent(req.url.split("?")[0]);

				const match = STATIC_ASSET_DIRS.find(({ source, urlPrefix }) => {
					if (urlPrefix && !urlPath.startsWith(urlPrefix + "/") && urlPath !== urlPrefix) return false;
					if (!urlPrefix && urlPath.startsWith("/@")) return false;

					const relativePath = urlPrefix ? urlPath.slice(urlPrefix.length) : urlPath;
					const filePath = path.resolve(projectRootDir, source, "." + relativePath);

					const sourceDir = path.resolve(projectRootDir, source) + path.sep;
					if (!filePath.startsWith(sourceDir)) return false;

					return existsSync(filePath) && !statSync(filePath).isDirectory();
				});
				if (!match) return next();
				const { source, urlPrefix } = match;

				const relativePath = urlPrefix ? urlPath.slice(urlPrefix.length) : urlPath;
				const filePath = path.resolve(projectRootDir, source, "." + relativePath);
				const extension = path.extname(filePath).toLowerCase();
				const contentType = MIME_TYPES[extension] || "application/octet-stream";

				res.setHeader("Content-Type", contentType);
				res.end(readFileSync(filePath));
			});
		},
		// Build: copy the listed directories into the output
		writeBundle(options) {
			STATIC_ASSET_DIRS.forEach(({ source, urlPrefix }) => {
				const sourceDir = path.resolve(projectRootDir, source);
				const destinationDir = path.join(options.dir || "dist", urlPrefix.replace(/^\//, ""));

				if (existsSync(sourceDir)) cpSync(sourceDir, destinationDir, { recursive: true });
			});
		},
	};
}

function wasmSize(): PluginOption {
	return {
		name: "wasm-size",
		config(_, { command }) {
			if (command !== "build") return;

			const wasmPath = path.resolve(projectRootDir, "wrapper/pkg/graphite_wasm_wrapper_bg.wasm");
			if (!existsSync(wasmPath)) return;

			return { define: { __WASM_SIZE__: String(statSync(wasmPath).size) } };
		},
	};
}
