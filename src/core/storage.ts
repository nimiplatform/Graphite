import { parseProjectJson } from './export';
import { createStarterWorkspace } from './presets';
import type { GraphiteWorkspace } from './types';

export const GRAPHITE_STORAGE_KEY = 'graphite.nimi.workspace.v1';

export function loadGraphiteWorkspace(): GraphiteWorkspace {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createStarterWorkspace();
  }
  try {
    const raw = window.localStorage.getItem(GRAPHITE_STORAGE_KEY);
    if (!raw) {
      return createStarterWorkspace();
    }
    return parseProjectJson(raw);
  } catch {
    return createStarterWorkspace();
  }
}

export function saveGraphiteWorkspace(workspace: GraphiteWorkspace): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(GRAPHITE_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
