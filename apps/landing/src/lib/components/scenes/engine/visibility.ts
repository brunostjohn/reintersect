import type { SceneId } from "$lib/components/scenes/types";

export const MIN_ACTIVE_VISIBILITY = 0.5;
export const MIN_READY_VISIBILITY = MIN_ACTIVE_VISIBILITY;
export const READY_DWELL_MS = 200;
export const RESET_ABSENCE_MS = 8000;

export interface VisibilityEntry {
  id: SceneId;
  visible: number;
  minVisibility?: number;
  readySince: number | null;
  manualPaused: boolean;
  completed: boolean;
  suspended: boolean;
  zeroSince: number | null;
  resetPending: boolean;
  replayIntent: boolean;
}

export interface SelectVisibleSceneOptions {
  entries: readonly VisibilityEntry[];
  current: SceneId | null;
  now: number;
  documentVisible: boolean;
}

export interface VisibilityMeasurement {
  intersectionHeight: number;
  targetHeight: number;
}

const clampVisibility = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

export const normalizedVisibility = ({
  intersectionHeight,
  targetHeight,
}: VisibilityMeasurement) => {
  if (
    !(Number.isFinite(intersectionHeight) && Number.isFinite(targetHeight)) ||
    targetHeight <= 0
  ) {
    return 0;
  }

  return clampVisibility(intersectionHeight / targetHeight);
};

export const visibilityFloor = (entry: Pick<VisibilityEntry, "minVisibility">) =>
  entry.minVisibility ?? MIN_ACTIVE_VISIBILITY;

const isActiveEntry = (entry: VisibilityEntry) =>
  !(entry.manualPaused || entry.completed || entry.suspended || entry.resetPending) &&
  entry.visible >= visibilityFloor(entry);

const isReadyEntry = (entry: VisibilityEntry, now: number) =>
  isActiveEntry(entry) && entry.readySince !== null && now - entry.readySince >= READY_DWELL_MS;

const mostVisible = (entries: readonly VisibilityEntry[], current: SceneId | null) =>
  entries.reduce<VisibilityEntry | undefined>((best, entry) => {
    if (!best || entry.visible > best.visible) return entry;
    if (entry.visible === best.visible && entry.id === current) return entry;
    return best;
  }, undefined);

export const updateReadySince = (entry: VisibilityEntry, now: number) => {
  if (
    !Number.isFinite(now) ||
    entry.manualPaused ||
    entry.completed ||
    entry.suspended ||
    entry.resetPending ||
    entry.visible < visibilityFloor(entry)
  ) {
    return null;
  }

  return entry.readySince ?? now;
};

export const selectVisibleScene = ({
  entries,
  current,
  now,
  documentVisible,
}: SelectVisibleSceneOptions): SceneId | null => {
  if (!(documentVisible && Number.isFinite(now))) return null;

  const activeEntries = entries.filter(isActiveEntry);
  const requested = activeEntries.find((entry) => entry.replayIntent);
  if (requested) return requested.id;

  const currentEntry = activeEntries.find((entry) => entry.id === current);
  const readyEntries = activeEntries.filter((entry) => isReadyEntry(entry, now));
  const nextEntry = mostVisible(readyEntries, current);

  if (!nextEntry) return currentEntry?.id ?? null;
  if (!currentEntry) return nextEntry.id;
  if (currentEntry.visible < visibilityFloor(currentEntry)) return nextEntry.id;
  if (nextEntry.visible > currentEntry.visible) return nextEntry.id;

  return currentEntry.id;
};
