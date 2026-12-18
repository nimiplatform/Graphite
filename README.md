# Graphite (Nimi App Adaptation)

Local-first procedural vector graphics & node-graph studio adapted for Nimi (`managed-web` + `web`).

## Upstream Provenance

- **Upstream repository:** https://github.com/GraphiteEditor/Graphite
- **Baseline commit:** `c609696` (*Add a DocumentLocks trait and test multiple editor windows sharing one document store (#5170)*)
- **Upstream license:** Dual-licensed under Apache-2.0 ([LICENSE-APACHE](LICENSE-APACHE), [LICENSE](LICENSE)) and MIT ([LICENSE-MIT](LICENSE-MIT))

This Nimi adaptation replaces the heavy Rust/Cargo/WASM toolchain with a self-contained TypeScript + React + Vite procedural vector engine (`src/core/graph.ts`) preserving Graphite's dark studio charcoal + luminous cobalt/teal node-graph aesthetic and nondestructive vector modifier workflow, wired cleanly into Nimi v2 (`<nimi-shell>`, `vector_architect` AI slot, and `io.github.nimiplatform.graphite.artboards.v1` integration provider).

## Development & Verification

```bash
pnpm install
pnpm exec nimi-app sync
pnpm exec tsc --noEmit
pnpm test
pnpm run build
pnpm run build:web
pnpm exec nimi-app check --json
pnpm exec nimi-app pack --target desktop-universal --json
```

Local dev server runs on `http://127.0.0.1:4492` (`pnpm run dev:web` or `pnpm run dev`).
