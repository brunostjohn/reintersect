const SNAPSHOT_CACHE_MAX_ENTRIES = 200;

const snapshots = new Map<string, string>();

export const snapshotFor = (url: string) => {
  const snapshot = snapshots.get(url);
  if (snapshot === undefined) return;

  snapshots.delete(url);
  snapshots.set(url, snapshot);
  return snapshot;
};

export const storeSnapshot = (url: string, blob: Blob) => {
  const previous = snapshots.get(url);
  if (previous !== undefined) URL.revokeObjectURL(previous);

  const snapshot = URL.createObjectURL(blob);
  snapshots.delete(url);
  snapshots.set(url, snapshot);

  for (const [oldest, oldestSnapshot] of snapshots) {
    if (snapshots.size <= SNAPSHOT_CACHE_MAX_ENTRIES) break;

    snapshots.delete(oldest);
    URL.revokeObjectURL(oldestSnapshot);
  }

  return snapshot;
};
