import type { ResultType, TTL } from "@reintersect/database/zero";
import type { GetQueryReturnType } from "@/hooks/useGrowPagination";

export type ChatQueryDir = "forward" | "backward";

export type ChatChainDirection = "older" | "newer";

export type ChatPivot<TCursor> =
  | { kind: "row"; key: string; cursor: TCursor; viewId?: string }
  | { kind: "cursor"; cursor: TCursor }
  | { kind: "head"; viewId: string };

export interface ChatPageArgs<TCursor> {
  dir: ChatQueryDir;
  limit: number;
  start: TCursor | null;
  inclusive?: boolean;
}

export interface ChatView<TData> {
  addListener(listener: (data: TData, resultType: ResultType) => void): () => void;
  destroy(): void;
}

export interface ChatViewSource<TRow, TCursor> {
  page(args: ChatPageArgs<TCursor>): ChatView<readonly TRow[]>;
  single(key: string): ChatView<TRow | undefined>;
}

export interface ChatPageState<TRow> {
  rows: readonly TRow[];
  resultType: ResultType;
  openedAt: number;
  frozen: boolean;
}

export interface ChatSingleState<TRow> {
  row: TRow | undefined;
  resultType: ResultType;
  openedAt: number;
}

export interface UnreadRange {
  after: string;
  through: string;
}

export interface ChatUnreadConfig<TRow, TCursor> {
  range: UnreadRange | null | undefined;
  positionOf: (row: TRow) => string;
  isOwn: (row: TRow) => boolean;
  cursorAt?: (position: string) => TCursor;
}

export type ChatLandingSource = "open" | "scroll" | "unread";

export type ChatLandingTarget =
  | { kind: "end" }
  | { kind: "key"; key: string; source: ChatLandingSource };

export interface ChatLanding {
  id: number;
  generation: number;
  target: ChatLandingTarget;
  animated: boolean;
  veiled: boolean;
}

export interface ChatLanded {
  key: string;
  source: ChatLandingSource;
}

export interface ChatRowEntry<TRow> {
  kind: "row";
  key: string;
  row: TRow;
  previous: TRow | undefined;
  next: TRow | undefined;
  isFirstUnread: boolean;
}

export type ChatWindowStatus = "opening" | "ready" | "error";

export interface ChatWindowSnapshot<TRow> {
  status: ChatWindowStatus;
  generation: number;
  version: number;
  rows: readonly TRow[];
  entries: readonly ChatRowEntry<TRow>[];
  startProven: boolean;
  endProven: boolean;
  loadingStart: boolean;
  loadingEnd: boolean;
  empty: boolean;
  navigating: boolean;
  firstUnreadKey: string | null;
  missingKey: string | null;
  landing: ChatLanding | null;
  isAtEnd: boolean;
  awayFromEnd: boolean;
}

export interface ChatScrollMetrics {
  offset: number;
  contentHeight: number;
  viewportHeight: number;
  version: number;
}

export interface ChatScrollReport extends ChatScrollMetrics {
  user: boolean;
}

export interface ChatVisibleRange {
  firstKey: string;
  lastKey: string;
}

export interface ChatListController {
  reportScroll(report: ChatScrollReport): void;
  reportLayout(metrics: ChatScrollMetrics): void;
  reportVisible?(range: ChatVisibleRange): void;
  landed(id: number): void;
  isPinned(): boolean;
}

export interface ChatScrollOptions {
  animated?: boolean;
}

export interface ChatWindow<TRow> extends ChatWindowSnapshot<TRow> {
  scrollToKey: (key: string, options?: ChatScrollOptions) => void;
  jumpToLatest: () => void;
  retry: () => void;
  controller: ChatListController;
}

export interface ChatWindowConfig<TRow, TCursor> {
  keyOf: (row: TRow) => string;
  cursorOf: (row: TRow) => TCursor;
  pageSize: number;
  openAt?: string | null;
  unread?: ChatUnreadConfig<TRow, TCursor>;
  onLanded?: (landed: ChatLanded) => void;
  onReachedEnd?: (row: TRow) => void;
}

export interface UseChatWindowOptions<TRow, TCursor> extends ChatWindowConfig<TRow, TCursor> {
  scope: string;
  pageQuery: (args: ChatPageArgs<TCursor>) => GetQueryReturnType<TRow>;
  singleQuery: (key: string) => GetQueryReturnType<TRow | undefined>;
  ttl?: TTL;
  enabled?: boolean;
}
