# Graphite — Procedural Vector & Node-Graph Studio

Graphite is a local-first procedural vector graphics editor and node-graph studio. Build crisp, infinitely scalable SVG artwork using nondestructive shape primitives wired through live procedural modifier nodes—including transforms, radial arrays, grid repeaters, symmetry mirrors, styling, drop shadows, and wave/jitter perturbation—plus export clean SVG, PNG, and JSON project files, with an optional on-demand **AI Vector Architect**.

## First Steps

1. **Open and explore immediately** — Graphite opens with three preloaded procedural starter artworks (*Geometric Solar Emblem*, *Isometric Tech Badge*, and *Radial Mandala Pattern*). No account sign-in or server setup is required to draw, edit node graphs, or export artwork.
2. **Draw and manipulate directly on the canvas** — Pick a tool from the left shelf (**Select**, **Rectangle**, **Ellipse**, **Polygon/Star**, **Cubic Bezier Path**, **Text**, or **Pan**) to place new layers or select, drag, and scale existing shapes with optional grid snapping and zoom controls.
3. **Edit nondestructive procedural node graphs** — Click **Node Graph** in the top bar to switch between **Viewport**, **Split Viewport + Node Graph**, and **Full Node Graph** views. Add, reorder, bypass, or adjust live sliders on **Transform**, **Radial Array**, **Grid Repeat**, **Mirror Symmetry**, **Fill & Stroke Style**, **Shadow & Blur**, and **Wave / Jitter Perturb** modifier nodes while watching the SVG viewport update deterministically in real time.
4. **Manage layers, history, and artboards** — Use the right inspector to toggle visibility or locks, change opacity and blend modes, edit fill and stroke colors, undo/redo changes, or create additional artboards.
5. **Export anywhere** — Click **Export SVG** for clean standalone vector markup, **Export PNG** for 2x HiDPI raster images, or **Export / Import JSON** to save and reload full procedural Graphite projects.

## Optional AI Vector Architect (Nimi Runtime)

Click **AI Architect** in the toolbar whenever you want on-demand procedural design assistance powered by your connected Nimi PC (`vector_architect` text generation slot):

- Enter a visual design brief (or click **Sample Brief** to test with a Nordic aurora mountain emblem prompt) and click **Generate Vector Graph**.
- Inspect the generated palette, live SVG preview, and node breakdown, then click **Insert into Canvas** to compile the procedural layers directly onto your active artboard.

If Nimi is not connected or the `vector_architect` model slot is not configured yet, invoking generation opens Nimi Center to guide setup while leaving all local artboards, layers, and undo history intact.

## Cross-App Artboards Integration

When connected to Nimi Runtime, Graphite passively registers a local integration (`io.github.nimiplatform.graphite.artboards.v1`) exposing read operations `artboards.list` (list local artboards and layer/node counts) and `artboards.export_svg` (serialize a requested or active artboard to clean SVG markup) for approved Nimi Apps.

## Data & Privacy

- All artboards, procedural layers, node parameters, and project settings are stored locally in your browser's `localStorage` on this device.
- No telemetry, remote image tracking, or publisher-operated external network requests are performed.
- Only the visual design brief you explicitly submit inside **AI Vector Architect** is sent to your configured Nimi Runtime model slot.
- Export portable **SVG**, **PNG**, or **Graphite JSON** files at any time.

## Limitations

- This standalone local-first Nimi edition implements a fast TypeScript procedural vector engine in the browser rather than the upstream Rust/WebAssembly raster/GPU compositor; advanced raster brush painting, GPU compositing, and `.graphite` binary Rust document import are not included.
- PNG raster export depends on browser `<canvas>` SVG rendering support.

## Help & Upstream Project

- Graphite Nimi adaptation & issue tracker: https://github.com/nimiplatform/Graphite/issues
- Upstream Graphite project (Apache-2.0 / MIT dual license): https://github.com/GraphiteEditor/Graphite
- Upstream Graphite website & documentation: https://graphite.art/
