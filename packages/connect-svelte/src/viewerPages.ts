import type {
  ViewConversationPage,
  ViewConversationSummary,
  ViewEventRow,
  ViewerEdgeState,
  ViewerListEntry,
  ViewerListTarget,
  ViewerNeighbour,
  ViewerRun,
  ViewReply,
  ViewReplyPage,
  ViewReplyRow,
  ViewResources,
} from "./types";
import { Array, Match, Option, pipe, Record } from "effect";

const LANDING_INSET_PX = 16;

const FLOW_WINDOW_ROWS = 100;

export const dedupeById = <TRow extends { readonly id: string }>(rows: ReadonlyArray<TRow>) => {
  const seen = new Set<string>();

  return Array.filter(rows, ({ id }) => {
    if (seen.has(id)) return false;

    seen.add(id);
    return true;
  });
};

export const conversationRun = (pages: ReadonlyArray<ViewConversationPage>) => ({
  rows: dedupeById(Array.flatMap(pages, ({ items }) => items)),
  provenStart: Option.match(Array.head(pages), {
    onNone: () => true,
    onSome: ({ newerCursor }) => newerCursor === null,
  }),
  provenEnd: Option.match(Array.last(pages), {
    onNone: () => true,
    onSome: ({ olderCursor }) => olderCursor === null,
  }),
});

export const replyRun = (pages: ReadonlyArray<ViewReplyPage>) => ({
  rows: dedupeById(Array.flatMap(pages, ({ items }) => items)),
  provenStart: Option.match(Array.head(pages), {
    onNone: () => true,
    onSome: ({ previousCursor }) => previousCursor === null,
  }),
  provenEnd: Option.match(Array.last(pages), {
    onNone: () => true,
    onSome: ({ nextCursor }) => nextCursor === null,
  }),
});

export const anchorMissing = (
  pages: ReadonlyArray<{ readonly anchorId: string | null }>,
  around: string | null,
) => around !== null && !Array.some(pages, ({ anchorId }) => anchorId === around);

export const neighbourAt = <TRow>(run: ViewerRun<TRow>, index: number) => {
  if (index < 0) return run.provenStart ? undefined : null;
  if (index >= run.rows.length) return run.provenEnd ? undefined : null;

  return run.rows[index];
};

interface PrependOptions<TRow> {
  readonly previous: ReadonlyArray<TRow>;
  readonly next: ReadonlyArray<TRow>;
  readonly keyOf: (row: TRow) => string;
}

export const isPrepend = <TRow>({ previous, next, keyOf }: PrependOptions<TRow>) =>
  pipe(
    Array.head(previous),
    Option.flatMap((first) => Array.findFirstIndex(next, (row) => keyOf(row) === keyOf(first))),
    Option.exists((index) => index > 0),
  );

export const isViewerEvent = (row: ViewReplyRow): row is ViewEventRow => row.kind === "event";

export const conversationRowId = ({ id }: ViewConversationSummary) => `post-${id}`;

export const replyRowId = (row: ViewReplyRow) =>
  isViewerEvent(row) ? `event-${row.id}` : `reply-${row.id}`;

const threadOf = (row: ViewerNeighbour<ViewReplyRow>) =>
  row === null || row === undefined || isViewerEvent(row) ? null : row.rootReplyId;

interface NeighbourOptions<TRow> {
  readonly previous: ViewerNeighbour<TRow>;
  readonly next: ViewerNeighbour<TRow>;
}

interface ReplyEdgeOptions extends NeighbourOptions<ViewReplyRow> {
  readonly row: ViewReply;
}

export const replyBlockEdges = ({ row, previous, next }: ReplyEdgeOptions) => ({
  start:
    row.depth === 0 ||
    previous === undefined ||
    (previous !== null && threadOf(previous) !== row.rootReplyId),
  end: next === undefined || (next !== null && threadOf(next) !== row.rootReplyId),
});

const isLoadedEvent = (row: ViewerNeighbour<ViewReplyRow>) =>
  row !== null && row !== undefined && isViewerEvent(row);

export const eventLinks = ({ previous, next }: NeighbourOptions<ViewReplyRow>) => ({
  linksToPrevious: isLoadedEvent(previous),
  linksToNext: isLoadedEvent(next),
});

interface EdgeStateOptions {
  readonly fetching: boolean;
  readonly failed: boolean;
}

export const edgeState = ({ fetching, failed }: EdgeStateOptions): ViewerEdgeState => {
  if (fetching) return "fetching";

  return failed ? "failed" : "idle";
};

export interface LandingOffsetOptions {
  readonly target: ViewerListTarget;
  readonly start: number;
  readonly size: number;
  readonly viewport: number;
  readonly max: number;
}

export const landingOffset = ({ target, start, size, viewport, max }: LandingOffsetOptions) => {
  const offset = Match.value(target).pipe(
    Match.when({ placement: "offset" }, ({ offset: within }) => start + within),
    Match.when({ placement: "end" }, () => max),
    Match.when(
      () => size + LANDING_INSET_PX * 2 >= viewport,
      () => start - LANDING_INSET_PX,
    ),
    Match.orElse(() => start + (size - viewport) / 2),
  );

  return Math.min(Math.max(0, offset), Math.max(0, max));
};

export interface RowViewportOptions {
  readonly start: number;
  readonly size: number;
  readonly offset: number;
  readonly viewport: number;
}

export const rowInViewport = ({ start, size, offset, viewport }: RowViewportOptions) =>
  start < offset + viewport && start + size > offset;

interface FlowWindowOptions {
  readonly count: number;
  readonly anchor: number;
}

export const flowWindow = ({ count, anchor }: FlowWindowOptions) => {
  const from = Math.max(0, Math.min(anchor - FLOW_WINDOW_ROWS / 2, count - FLOW_WINDOW_ROWS));

  return { from, to: Math.min(count, from + FLOW_WINDOW_ROWS) };
};

export interface EntryListTargetOptions<TRow> {
  readonly rows: ReadonlyArray<TRow>;
  readonly entry: ViewerListEntry;
  readonly keyOf: (row: TRow) => string;
}

export const entryListTarget = <TRow>({ rows, entry, keyOf }: EntryListTargetOptions<TRow>) =>
  Option.getOrNull(
    Option.map(
      Option.filter(Array.last(rows), () => entry === "end"),
      (last): ViewerListTarget => ({ key: keyOf(last), placement: "end" }),
    ),
  );

export const hasVideoTokens = (resources: ReadonlyArray<ViewResources>) =>
  Array.some(resources, ({ videos }) => Record.some(videos, ({ tokens }) => tokens !== null));
