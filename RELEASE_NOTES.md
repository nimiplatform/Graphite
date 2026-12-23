# Release Notes — Graphite 0.1.0

- Initial Nimi App v2 release of Graphite, the open-source Rust/WebAssembly vector graphics editor and procedural node-graph design engine, for Managed Web and Hosted Web carriers.
- Supports immediate guest-mode vector drawing, nondestructive node-graph editing, bundled demo artworks, and local `.graphite`, SVG, PNG, and JPEG export.
- Adopts Nimi App Shell 0.28, SDK 0.27.1, and App Tools 0.18.1 with canonical session snapshot lifecycle (`snapshot.revoked` and `snapshot.view.viewKey`) and an optional on-demand AI Vector Assistant (`design_assistant`) that inserts generated SVG layers directly into the active document.
- Automates `wasm32-unknown-unknown` target and pinned `wasm-bindgen-cli` provisioning in `scripts/build-wasm.mjs` for clean CI builds.
