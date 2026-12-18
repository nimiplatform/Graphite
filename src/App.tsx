import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Download,
  FileJson,
  GitBranch,
  Grid3x3,
  Hand,
  ImageDown,
  Magnet,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  Sparkles,
  Square,
  Star,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AiArchitectDrawer } from './components/AiArchitectDrawer';
import { GraphiteBrandMark } from './components/GraphiteBrandMark';
import { InspectorPanel } from './components/InspectorPanel';
import { NodeGraphView } from './components/NodeGraphView';
import { ViewportCanvas } from './components/ViewportCanvas';
import {
  downloadArtboardSvg,
  exportArtboardPng,
  parseProjectJson,
  serializeProjectJson,
  slugifyFilename,
  triggerFileDownload,
} from './core/export';
import { evaluateArtboard } from './core/graph';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  replaceHistoryPresent,
  undoHistory,
} from './core/history';
import {
  createDefaultModifier,
  createId,
  createLayerFromTool,
} from './core/presets';
import { loadGraphiteWorkspace, saveGraphiteWorkspace } from './core/storage';
import type {
  Artboard,
  GraphiteWorkspace,
  ModifierNode,
  ModifierType,
  ProceduralLayer,
  ShapeNode,
  ToolId,
  WorkspaceViewMode,
} from './core/types';
import type { GeneratedVectorPlan } from './nimi/architect';
import { attachGraphiteArtboardsProvider } from './nimi/artboards-provider';
import { startPassiveNimiLifecycleObserver } from './nimi/runtime';

const TOOL_ITEMS: ReadonlyArray<{
  readonly id: ToolId;
  readonly label: string;
  readonly shortcut: string;
  readonly icon: React.FC<{ className?: string }>;
}> = [
  { id: 'select', label: 'Select & Transform', shortcut: 'V', icon: MousePointer2 },
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'E', icon: Circle },
  { id: 'polygon', label: 'Star / Polygon', shortcut: 'S', icon: Star },
  { id: 'path', label: 'Cubic Bezier Path', shortcut: 'P', icon: PenTool },
  { id: 'text', label: 'Typography', shortcut: 'T', icon: Type },
  { id: 'pan', label: 'Pan Viewport', shortcut: 'H', icon: Hand },
];

export const App: React.FC = () => {
  const [history, setHistory] = useState(() => createHistory(loadGraphiteWorkspace()));
  const workspace = history.present;
  const workspaceRef = useRef<GraphiteWorkspace>(workspace);
  workspaceRef.current = workspace;

  const activeArtboard = useMemo(
    () =>
      workspace.artboards.find((a) => a.id === workspace.activeArtboardId) ??
      workspace.artboards[0]!,
    [workspace],
  );

  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    () => activeArtboard.layers[activeArtboard.layers.length - 1]?.id ?? null,
  );
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>('split');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Persist workspace to localStorage whenever present changes
  useEffect(() => {
    saveGraphiteWorkspace(workspace);
  }, [workspace]);

  // Passive Nimi v2 lifecycle observer + cross-app artboards provider (zero startup prompts)
  useEffect(() => {
    const detachLifecycle = startPassiveNimiLifecycleObserver({
      onTransientDisconnect: () => {
        // Local artboards, layers, and node graphs remain fully intact on transient disconnect.
      },
    });
    const detachProvider = attachGraphiteArtboardsProvider({
      readWorkspace: () => workspaceRef.current,
    });
    return () => {
      detachLifecycle();
      detachProvider();
    };
  }, []);

  // Ensure selected layer exists in active artboard
  const selectedLayer = useMemo(
    () => activeArtboard.layers.find((l) => l.id === selectedLayerId) ?? null,
    [activeArtboard, selectedLayerId],
  );

  const evaluated = useMemo(() => evaluateArtboard(activeArtboard), [activeArtboard]);

  const showToast = useCallback((message: string) => {
    setStatusNotice(message);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const commitWorkspace = useCallback(
    (updater: (prev: GraphiteWorkspace) => GraphiteWorkspace) => {
      setHistory((prev) => pushHistory(prev, updater(prev.present)));
    },
    [],
  );

  const mutateActiveArtboard = useCallback(
    (updater: (board: Artboard) => Artboard, recordHistory = true) => {
      const now = new Date().toISOString();
      const apply = (ws: GraphiteWorkspace): GraphiteWorkspace => ({
        ...ws,
        artboards: ws.artboards.map((board) =>
          board.id === ws.activeArtboardId
            ? { ...updater(board), updatedAt: now }
            : board,
        ),
      });
      setHistory((prev) =>
        recordHistory
          ? pushHistory(prev, apply(prev.present))
          : replaceHistoryPresent(prev, apply(prev.present)),
      );
    },
    [],
  );

  // Keyboard shortcuts (Undo/Redo, Delete layer, Tool keys)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          setHistory((prev) => redoHistory(prev));
        } else {
          setHistory((prev) => undoHistory(prev));
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        setHistory((prev) => redoHistory(prev));
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'v') setActiveTool('select');
      else if (key === 'r') setActiveTool('rect');
      else if (key === 'e') setActiveTool('ellipse');
      else if (key === 's' && !e.ctrlKey && !e.metaKey) setActiveTool('polygon');
      else if (key === 'p') setActiveTool('path');
      else if (key === 't') setActiveTool('text');
      else if (key === 'h') setActiveTool('pan');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectArtboard = (artboardId: string) => {
    const nextBoard = workspace.artboards.find((a) => a.id === artboardId);
    if (!nextBoard) return;
    setHistory((prev) =>
      replaceHistoryPresent(prev, { ...prev.present, activeArtboardId: artboardId }),
    );
    setSelectedLayerId(nextBoard.layers[nextBoard.layers.length - 1]?.id ?? null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCreateArtboard = () => {
    const now = new Date().toISOString();
    const id = createId('art');
    const newBoard: Artboard = {
      id,
      name: `Procedural Canvas ${workspace.artboards.length + 1}`,
      width: 800,
      height: 600,
      background: '#141923',
      showGrid: true,
      gridSize: 20,
      snapToGrid: true,
      layers: [],
      createdAt: now,
      updatedAt: now,
    };
    commitWorkspace((prev) => ({
      ...prev,
      activeArtboardId: id,
      artboards: [...prev.artboards, newBoard],
    }));
    setSelectedLayerId(null);
  };

  const handleCreateLayerAt = (kind: ShapeNode['kind'], x: number, y: number) => {
    const newLayer = createLayerFromTool(kind, x, y, activeArtboard.layers.length);
    mutateActiveArtboard((board) => ({
      ...board,
      layers: [...board.layers, newLayer],
    }));
    setSelectedLayerId(newLayer.id);
    setActiveTool('select');
  };

  const handleUpdateLayer = (layerId: string, patch: Partial<ProceduralLayer>) => {
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
    }));
  };

  const handleUpdateShape = (layerId: string, nextShape: ShapeNode) => {
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.map((l) => (l.id === layerId ? { ...l, shape: nextShape } : l)),
    }));
  };

  const handleLiveLayerTransform = (
    layerId: string,
    nextShape: ShapeNode,
    commit: boolean,
  ) => {
    mutateActiveArtboard(
      (board) => ({
        ...board,
        layers: board.layers.map((l) => (l.id === layerId ? { ...l, shape: nextShape } : l)),
      }),
      commit,
    );
  };

  const handleDuplicateLayer = (layerId: string) => {
    const orig = activeArtboard.layers.find((l) => l.id === layerId);
    if (!orig) return;
    const copy: ProceduralLayer = {
      ...orig,
      id: createId('layer'),
      name: `${orig.name} Copy`,
      modifiers: orig.modifiers.map((m) => ({ ...m, id: createId('mod') })),
    };
    mutateActiveArtboard((board) => ({
      ...board,
      layers: [...board.layers, copy],
    }));
    setSelectedLayerId(copy.id);
  };

  const handleDeleteLayer = (layerId: string) => {
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.filter((l) => l.id !== layerId),
    }));
    if (selectedLayerId === layerId) {
      const remaining = activeArtboard.layers.filter((l) => l.id !== layerId);
      setSelectedLayerId(remaining[remaining.length - 1]?.id ?? null);
    }
  };

  const handleReorderLayer = (layerId: string, direction: -1 | 1) => {
    mutateActiveArtboard((board) => {
      const idx = board.layers.findIndex((l) => l.id === layerId);
      const nextIdx = idx + direction;
      if (idx < 0 || nextIdx < 0 || nextIdx >= board.layers.length) return board;
      const next = [...board.layers];
      const [moved] = next.splice(idx, 1);
      next.splice(nextIdx, 0, moved!);
      return { ...board, layers: next };
    });
  };

  const handleAddModifier = (layerId: string, type: ModifierType) => {
    const mod = createDefaultModifier(type, activeArtboard.width, activeArtboard.height);
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.map((l) =>
        l.id === layerId ? { ...l, modifiers: [...l.modifiers, mod] } : l,
      ),
    }));
  };

  const handleUpdateModifier = (
    layerId: string,
    modifierId: string,
    nextMod: ModifierNode,
  ) => {
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.map((l) =>
        l.id === layerId
          ? {
              ...l,
              modifiers: l.modifiers.map((m) => (m.id === modifierId ? nextMod : m)),
            }
          : l,
      ),
    }));
  };

  const handleRemoveModifier = (layerId: string, modifierId: string) => {
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.map((l) =>
        l.id === layerId
          ? { ...l, modifiers: l.modifiers.filter((m) => m.id !== modifierId) }
          : l,
      ),
    }));
  };

  const handleMoveModifier = (
    layerId: string,
    modifierId: string,
    direction: -1 | 1,
  ) => {
    mutateActiveArtboard((board) => ({
      ...board,
      layers: board.layers.map((l) => {
        if (l.id !== layerId) return l;
        const idx = l.modifiers.findIndex((m) => m.id === modifierId);
        const nextIdx = idx + direction;
        if (idx < 0 || nextIdx < 0 || nextIdx >= l.modifiers.length) return l;
        const next = [...l.modifiers];
        const [moved] = next.splice(idx, 1);
        next.splice(nextIdx, 0, moved!);
        return { ...l, modifiers: next };
      }),
    }));
  };

  const handleCycleGraphMode = () => {
    setViewMode((prev) =>
      prev === 'viewport' ? 'split' : prev === 'split' ? 'graph' : 'viewport',
    );
  };

  const handleExportSvg = () => {
    downloadArtboardSvg(activeArtboard);
    showToast(`Exported ${slugifyFilename(activeArtboard.name)}.svg`);
  };

  const handleExportPng = async () => {
    try {
      await exportArtboardPng(activeArtboard, 2);
      showToast(`Exported ${slugifyFilename(activeArtboard.name)}.png (2x)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PNG export failed.');
    }
  };

  const handleExportJson = () => {
    const json = serializeProjectJson(workspace);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    triggerFileDownload(blob, `${slugifyFilename(activeArtboard.name)}.graphite.json`);
    showToast('Exported Graphite JSON project');
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseProjectJson(text);
      commitWorkspace(() => imported);
      const nextBoard =
        imported.artboards.find((a) => a.id === imported.activeArtboardId) ??
        imported.artboards[0]!;
      setSelectedLayerId(nextBoard.layers[nextBoard.layers.length - 1]?.id ?? null);
      showToast(`Imported ${imported.artboards.length} artboard(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid Graphite JSON file.');
    }
  };

  const handleInsertAiPlan = (plan: GeneratedVectorPlan, applyBackdrop: boolean) => {
    const clonedLayers: ProceduralLayer[] = plan.layers.map((layer) => ({
      ...layer,
      id: createId('ai_layer'),
      modifiers: layer.modifiers.map((m) => ({ ...m, id: createId('mod') })),
    }));
    mutateActiveArtboard((board) => ({
      ...board,
      ...(applyBackdrop ? { background: plan.background } : {}),
      layers: [...board.layers, ...clonedLayers],
    }));
    const lastInserted = clonedLayers[clonedLayers.length - 1];
    if (lastInserted) {
      setSelectedLayerId(lastInserted.id);
    }
    showToast(`Inserted "${plan.title}" (${clonedLayers.length} layers)`);
  };

  const selectedEvaluatedInstances =
    evaluated.layers.find((l) => l.layerId === selectedLayer?.id)?.instances.length ?? 0;

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--gr-bg-studio)] text-[var(--gr-text)] overflow-hidden">
      {/* Top Studio Header Bar */}
      <header className="h-12 shrink-0 flex items-center justify-between gap-2 px-3 bg-[var(--gr-bg-studio)] border-b border-[var(--gr-border)]">
        {/* Left: Graphite Identity + Artboard Switcher */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <GraphiteBrandMark size={24} />
            <span className="text-sm font-bold tracking-tight text-[var(--gr-text)]">
              Graphite
            </span>
          </div>

          <span className="h-4 w-px bg-[var(--gr-border)]" />

          <div className="flex items-center gap-1 min-w-0">
            <select
              aria-label="Active artboard"
              value={activeArtboard.id}
              onChange={(e) => handleSelectArtboard(e.target.value)}
              className="max-w-[200px] px-2 py-1 rounded text-xs font-medium bg-[var(--gr-bg-panel)] border border-[var(--gr-border)] text-[var(--gr-text)] truncate"
            >
              {workspace.artboards.map((board) => (
                <option key={board.id} value={board.id}>
                  {board.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCreateArtboard}
              className="p-1.5 rounded bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
              title="New artboard"
              aria-label="New artboard"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center: View Mode, Undo/Redo, Grid/Snap, Zoom */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center rounded-md bg-[var(--gr-bg-panel)] border border-[var(--gr-border)] p-0.5">
            {(
              [
                ['viewport', 'Viewport'],
                ['split', 'Split'],
                ['graph', 'Node Graph'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                  viewMode === mode
                    ? 'bg-[var(--gr-accent-vector)]/20 text-[var(--gr-accent-vector)]'
                    : 'text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="gr-toggle-graph-btn"
            onClick={handleCycleGraphMode}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text)]"
            title="Cycle Viewport / Split / Full Node Graph mode"
          >
            <GitBranch className="w-3.5 h-3.5 text-[var(--gr-accent-teal)]" />
            <span className="hidden xl:inline">Graph</span>
          </button>

          <span className="h-4 w-px bg-[var(--gr-border)] mx-0.5" />

          <button
            type="button"
            disabled={!canUndo(history)}
            onClick={() => setHistory((prev) => undoHistory(prev))}
            className="p-1.5 rounded hover:bg-[var(--gr-bg-elevated)] disabled:opacity-35 text-[var(--gr-text)]"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo(history)}
            onClick={() => setHistory((prev) => redoHistory(prev))}
            className="p-1.5 rounded hover:bg-[var(--gr-bg-elevated)] disabled:opacity-35 text-[var(--gr-text)]"
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="h-4 w-px bg-[var(--gr-border)] mx-0.5" />

          <button
            type="button"
            onClick={() =>
              mutateActiveArtboard((b) => ({ ...b, showGrid: !b.showGrid }), false)
            }
            className={`p-1.5 rounded border ${
              activeArtboard.showGrid
                ? 'bg-[var(--gr-accent-vector)]/15 border-[var(--gr-accent-vector)]/40 text-[var(--gr-accent-vector)]'
                : 'border-transparent hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)]'
            }`}
            title="Toggle drafting grid"
            aria-label="Toggle grid"
          >
            <Grid3x3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              mutateActiveArtboard((b) => ({ ...b, snapToGrid: !b.snapToGrid }), false)
            }
            className={`p-1.5 rounded border ${
              activeArtboard.snapToGrid
                ? 'bg-[var(--gr-accent-teal)]/15 border-[var(--gr-accent-teal)]/40 text-[var(--gr-accent-teal)]'
                : 'border-transparent hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)]'
            }`}
            title="Toggle snap to grid"
            aria-label="Toggle snapping"
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          <div className="hidden lg:flex items-center gap-0.5 ml-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100))}
              className="p-1 rounded hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)]"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="px-1.5 py-0.5 rounded text-[11px] font-mono text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
              title="Reset zoom and pan"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.15) * 100) / 100))}
              className="p-1 rounded hover:bg-[var(--gr-bg-elevated)] text-[var(--gr-text-muted)]"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Export Actions + On-Demand AI Architect */}
        <div className="flex items-center gap-1.5">
          {statusNotice && (
            <span className="hidden xl:inline-block px-2 py-0.5 rounded text-[11px] bg-[var(--gr-accent-teal)]/15 text-[var(--gr-accent-teal)] border border-[var(--gr-accent-teal)]/35">
              {statusNotice}
            </span>
          )}

          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text)]"
            title="Export clean standalone SVG"
          >
            <Download className="w-3.5 h-3.5 text-[var(--gr-accent-vector)]" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPng()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text)]"
            title="Export 2x PNG raster"
          >
            <ImageDown className="w-3.5 h-3.5 text-[var(--gr-accent-graphic)]" />
            <span className="hidden sm:inline">PNG</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="p-1.5 rounded bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
            title="Export Graphite JSON project"
            aria-label="Export JSON"
          >
            <FileJson className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-1.5 rounded bg-[var(--gr-bg-panel)] hover:bg-[var(--gr-bg-elevated)] border border-[var(--gr-border)] text-[var(--gr-text-muted)] hover:text-[var(--gr-text)]"
            title="Import Graphite JSON project"
            aria-label="Import JSON"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportJsonFile(e)}
            className="hidden"
          />

          <button
            type="button"
            data-testid="gr-open-ai-btn"
            onClick={() => setAiDrawerOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer ${
              aiDrawerOpen
                ? 'bg-[var(--gr-accent-cobalt)] border-[var(--gr-accent-cobalt)] text-white'
                : 'bg-[var(--gr-accent-vector)]/15 hover:bg-[var(--gr-accent-vector)]/25 border-[var(--gr-accent-vector)]/50 text-[var(--gr-accent-vector)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Architect</span>
          </button>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Tool Shelf */}
        <nav
          aria-label="Vector tools"
          className="w-12 shrink-0 bg-[var(--gr-bg-panel)] border-r border-[var(--gr-border)] flex flex-col items-center py-2 gap-1.5"
        >
          {TOOL_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTool(item.id)}
                title={`${item.label} (${item.shortcut})`}
                aria-label={item.label}
                aria-pressed={active}
                className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[var(--gr-accent-cobalt)] text-white shadow-sm'
                    : 'text-[var(--gr-text-muted)] hover:text-[var(--gr-text)] hover:bg-[var(--gr-bg-elevated)]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </nav>

        {/* Center Viewport & Procedural Node Graph Stack */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {viewMode !== 'graph' && (
            <div className={viewMode === 'split' ? 'flex-[3] min-h-0 flex' : 'flex-1 min-h-0 flex'}>
              <ViewportCanvas
                evaluated={evaluated}
                activeTool={activeTool}
                selectedLayerId={selectedLayer?.id ?? null}
                zoom={zoom}
                pan={pan}
                onPanChange={setPan}
                onZoomChange={setZoom}
                onSelectLayer={setSelectedLayerId}
                onCreateLayerAt={handleCreateLayerAt}
                onLiveLayerTransform={handleLiveLayerTransform}
              />
            </div>
          )}

          {viewMode !== 'viewport' && (
            <div className={viewMode === 'split' ? 'flex-[2] min-h-[220px] flex' : 'flex-1 min-h-0 flex'}>
              <NodeGraphView
                artboard={activeArtboard}
                selectedLayer={selectedLayer}
                evaluatedInstanceCount={selectedEvaluatedInstances}
                onSelectLayer={setSelectedLayerId}
                onUpdateShape={handleUpdateShape}
                onUpdateModifier={handleUpdateModifier}
                onAddModifier={handleAddModifier}
                onRemoveModifier={handleRemoveModifier}
                onMoveModifier={handleMoveModifier}
              />
            </div>
          )}
        </main>

        {/* Right Layer Stack & Properties Inspector */}
        <InspectorPanel
          artboard={activeArtboard}
          selectedLayer={selectedLayer}
          onSelectLayer={setSelectedLayerId}
          onUpdateArtboard={(patch) =>
            mutateActiveArtboard((board) => ({ ...board, ...patch }))
          }
          onUpdateLayer={handleUpdateLayer}
          onDuplicateLayer={handleDuplicateLayer}
          onDeleteLayer={handleDeleteLayer}
          onReorderLayer={handleReorderLayer}
          onUpdateShape={handleUpdateShape}
          onAddModifier={handleAddModifier}
          onUpdateModifier={handleUpdateModifier}
          onRemoveModifier={handleRemoveModifier}
        />
      </div>

      {/* On-Demand AI Vector & Node-Graph Architect Drawer */}
      <AiArchitectDrawer
        open={aiDrawerOpen}
        artboard={activeArtboard}
        onClose={() => setAiDrawerOpen(false)}
        onInsertPlan={handleInsertAiPlan}
      />
    </div>
  );
};
