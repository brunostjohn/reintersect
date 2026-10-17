import type { ChatChainDirection, ChatPageArgs, ChatPageState } from "./types";

export const OPEN_TIMEOUT_MS = 3000;

interface EdgeArgsOptions<TCursor> {
  cursor: TCursor | null;
  limit: number;
  inclusive?: boolean;
}

export const seedArgs = <TCursor>(limit: number): ChatPageArgs<TCursor> => ({
  dir: "backward",
  limit,
  start: null,
});

export const olderArgs = <TCursor>({
  cursor,
  limit,
  inclusive,
}: EdgeArgsOptions<TCursor>): ChatPageArgs<TCursor> => ({
  dir: "backward",
  limit,
  start: cursor,
  ...(inclusive ? { inclusive: true } : {}),
});

export const newerArgs = <TCursor>({
  cursor,
  limit,
}: EdgeArgsOptions<TCursor>): ChatPageArgs<TCursor> => ({
  dir: "forward",
  limit,
  start: cursor,
});

type ChainPage<TRow> = ChatPageState<TRow> | undefined;

export const growthThreshold = (direction: ChatChainDirection, limit: number) =>
  direction === "newer" ? Math.ceil(limit / 2) : limit;

export interface PageUsableOptions<TRow> {
  readonly page: ChainPage<TRow>;
  readonly now: number;
  readonly holdsLanding?: (rows: readonly TRow[]) => boolean;
}

export const isPageUsable = <TRow>({ page, now, holdsLanding }: PageUsableOptions<TRow>) =>
  page !== undefined &&
  (page.resultType !== "unknown" ||
    (page.rows.length > 0 && (holdsLanding?.(page.rows) ?? true)) ||
    now - page.openedAt >= OPEN_TIMEOUT_MS);

export const isSeedUsable = <TRow>(seed: ChainPage<TRow>) =>
  seed !== undefined && (seed.resultType === "complete" || seed.rows.length > 0);
