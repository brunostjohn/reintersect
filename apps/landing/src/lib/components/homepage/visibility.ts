export type VisibilityChapterId = string;

export const MIN_ACTIVE_VISIBILITY = 0.5;
export const MIN_READY_VISIBILITY = MIN_ACTIVE_VISIBILITY;
export const READY_DWELL_MS = 200;
export const RESET_ABSENCE_MS = 8000;

export interface VisibilityEntry {
  id: VisibilityChapterId;
  visible: number;
  readySince: number | null;
  manualPaused: boolean;
  completed: boolean;
  suspended: boolean;
  zeroSince: number | null;
  resetPending: boolean;
  replayIntent: boolean;
}

export interface SelectVisibleChapterOptions {
  entries: readonly VisibilityEntry[];
  current: VisibilityChapterId | null;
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
  const denominator = targetHeight;

  if (!(Number.isFinite(intersectionHeight) && Number.isFinite(denominator)) || denominator <= 0) {
    return 0;
  }

  return clampVisibility(intersectionHeight / denominator);
};

const isActiveEntry = (entry: VisibilityEntry) =>
  !(entry.manualPaused || entry.completed || entry.suspended || entry.resetPending) &&
  entry.visible >= MIN_ACTIVE_VISIBILITY;

const isReadyEntry = (entry: VisibilityEntry, now: number) =>
  isActiveEntry(entry) &&
  entry.visible >= MIN_READY_VISIBILITY &&
  entry.readySince !== null &&
  now - entry.readySince >= READY_DWELL_MS;

const mostVisible = (entries: readonly VisibilityEntry[], current: VisibilityChapterId | null) =>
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
    entry.visible < MIN_READY_VISIBILITY
  ) {
    return null;
  }

  return entry.readySince ?? now;
};

export const selectVisibleChapter = ({
  entries,
  current,
  now,
  documentVisible,
}: SelectVisibleChapterOptions): VisibilityChapterId | null => {
  if (!(documentVisible && Number.isFinite(now))) return null;

  const activeEntries = entries.filter(isActiveEntry);
  const requested = activeEntries.find((entry) => entry.replayIntent);
  if (requested) return requested.id;

  const currentEntry = activeEntries.find((entry) => entry.id === current);
  const readyEntries = activeEntries.filter((entry) => isReadyEntry(entry, now));
  const nextEntry = mostVisible(readyEntries, current);

  if (!nextEntry) return currentEntry?.id ?? null;
  if (!currentEntry) return nextEntry.id;
  if (currentEntry.visible < MIN_READY_VISIBILITY) return nextEntry.id;
  if (nextEntry.visible > currentEntry.visible) return nextEntry.id;

  return currentEntry.id;
};
