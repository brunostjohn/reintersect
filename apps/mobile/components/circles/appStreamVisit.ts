interface SeenOptions {
  ids: ReadonlyArray<string>;
  counts: Readonly<Record<string, { count: number; complete: boolean }>>;
  selectedId: string | null;
  throughActivityAt: number | null;
  maxStreams: number;
}

export const streamsReadyToMarkSeen = ({
  ids,
  counts,
  selectedId,
  throughActivityAt,
  maxStreams,
}: SeenOptions) => {
  if (throughActivityAt === null || !ids.every((id) => counts[id]?.complete === true)) return [];
  return ids
    .filter((id) => (selectedId === null || id === selectedId) && (counts[id]?.count ?? 0) > 0)
    .slice(0, maxStreams);
};
