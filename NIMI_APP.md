# Graphite

Graphite is an open-source vector graphics editor and procedural node-graph design engine powered by Rust and WebAssembly. Combine familiar layer-based vector illustration with nondestructive node-graph pipelines, inspect and tweak procedural geometry in real time, and export clean SVG, PNG, or `.graphite` documents—augmented with an optional, on-demand **AI Vector Assistant**.

## First Steps

1. **Create or open a document immediately** — Launch Graphite in guest mode with no sign-in or server required. Start a blank document from the welcome screen or File menu, or explore the bundled demo artworks to see procedural node graphs in action.
2. **Draw with vector and layout tools** — Use the left toolbar (**Select**, **Path**, **Pen**, **Freehand**, **Spline**, **Line**, **Rectangle**, **Ellipse**, **Polygon**, **Text**, **Artboard**, **Gradient**, and **Eyedropper**) to create and reshape crisp vector layers on the WebGL 2 canvas.
3. **Edit nondestructively in the Node Graph** — Toggle the **Node Graph** panel (top-right toggle or `F10` / layer chain links) to wire procedural modifiers, transforms, boolean operations, repeaters, color adjustments, and image filters directly onto any layer.
4. **Organize layers and properties** — Manage document hierarchy, visibility, blending, clipping masks, and live node parameters from the **Layers** and **Properties** panels.
5. **Save and export** — Save native `.graphite` documents or export artwork to **SVG**, **PNG**, or **JPEG** via **File → Export**.

## Optional AI Vector Assistant (Nimi Runtime)

Click **AI Assistant** in Graphite's top title bar whenever you want on-demand vector illustration assistance powered by your connected Nimi PC (`design_assistant` text generation slot):

- Select your preferred model via the `<nimi-model-pill>` control inside the drawer.
- Describe a vector illustration, emblem, geometric motif, icon, or layout and click **Generate SVG**.
- Preview the streamed SVG vector output, then click **Insert SVG into Graphite Canvas** to import it directly as editable vector layers inside your live Graphite document.

If Nimi is not connected or `design_assistant` is not configured yet, clicking **Generate SVG** opens Nimi Center to guide setup while preserving your open Graphite documents and canvas state.

## Data & Privacy

- Documents, auto-save snapshots, and editor preferences are stored locally in your browser's Origin Private File System (OPFS) and IndexedDB on this device.
- No telemetry, remote tracking, or publisher-operated external network requests are performed during local editing.
- Only the prompt you explicitly submit inside **AI Vector Assistant** is sent to your configured Nimi Runtime model slot.
- Export portable `.graphite`, `.svg`, and `.png` files locally at any time.

## Limitations

- Graphite renders its canvas with WebGL 2 inside the browser/Electron renderer; hardware-accelerated WebGL 2 support is required.
- AI Vector Assistant generates standalone SVG vector markup imported via Graphite's native SVG importer; complex bitmap photography or external web fonts are not synthesized.

## Help & Upstream Project

- [Nimi fork](https://github.com/nimiplatform/Graphite) · [Report an issue](https://github.com/nimiplatform/nimi/issues)
- Upstream Graphite project (MIT / Apache-2.0 dual license): https://github.com/GraphiteEditor/Graphite
- Upstream documentation & website: https://graphite.art/
