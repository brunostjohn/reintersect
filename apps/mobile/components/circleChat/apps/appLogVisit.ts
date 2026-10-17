import { Array, pipe } from "effect";

interface WatermarkStream {
  readonly id: string;
  readonly createdAt: number;
  readonly revokedAt?: number | null;
  readonly subscriptions?:
    | { readonly subscribed: boolean; readonly lastSeenAt?: number | null }
    | undefined;
}

const isSubscribed = ({ subscriptions }: WatermarkStream) => subscriptions?.subscribed ?? true;

export interface UnseenCount {
  readonly count: number;
  readonly complete: boolean;
}

interface WatermarksOptions {
  readonly streams: ReadonlyArray<WatermarkStream>;
  readonly membershipCreatedAt: number;
}

export const streamWatermarks = ({ streams, membershipCreatedAt }: WatermarksOptions) =>
  new Map(
    Array.map(
      streams,
      (stream) =>
        [
          stream.id,
          stream.subscriptions?.lastSeenAt ?? Math.max(stream.createdAt, membershipCreatedAt),
        ] as const,
    ),
  );

interface UnseenTargetsOptions {
  readonly streams: ReadonlyArray<WatermarkStream>;
  readonly selectedStreamId: string | null;
}

export const unseenTargetIds = ({ streams, selectedStreamId }: UnseenTargetsOptions) =>
  pipe(
    streams,
    Array.filter(
      (stream) =>
        stream.revokedAt == null && (isSubscribed(stream) || stream.id === selectedStreamId),
    ),
    Array.map(({ id }) => id),
  );

interface MarkSeenOptions {
  readonly targets: ReadonlyArray<string>;
  readonly counts: ReadonlyMap<string, UnseenCount>;
  readonly chosen: ReadonlyArray<string> | null;
  readonly max: number;
}

export const unseenComplete = ({ targets, counts }: Pick<MarkSeenOptions, "targets" | "counts">) =>
  Array.every(targets, (id) => counts.get(id)?.complete === true);

export const markSeenStreams = ({ targets, counts, chosen, max }: MarkSeenOptions) =>
  pipe(
    targets,
    Array.filter(
      (id) => (counts.get(id)?.count ?? 0) > 0 && (chosen === null || chosen.includes(id)),
    ),
    Array.take(max),
  );

interface VisitCountOptions {
  readonly id: string;
  readonly visited: ReadonlySet<string>;
  readonly baseline: ReadonlyMap<string, number> | null;
  readonly counts: ReadonlyMap<string, UnseenCount>;
}

export const visitCount = ({ id, visited, baseline, counts }: VisitCountOptions) =>
  visited.has(id) ? 0 : Math.max(baseline?.get(id) ?? 0, counts.get(id)?.count ?? 0);

export const unseenTotal = (
  targets: ReadonlyArray<string>,
  counts: ReadonlyMap<string, UnseenCount>,
) => Array.reduce(targets, 0, (total, id) => total + (counts.get(id)?.count ?? 0));
