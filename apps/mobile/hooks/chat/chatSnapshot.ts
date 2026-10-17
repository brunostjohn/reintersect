import type { ChatGeneration } from "./chatGeneration";
import type { ChatScrollState } from "./chatScrollState";
import type { ChatLanding, ChatRowEntry, ChatWindowSnapshot, ChatWindowStatus } from "./types";
import { isAtBottom, isAwayFromBottom } from "./chatViewport";

export const emptySnapshot = <TRow>(): ChatWindowSnapshot<TRow> => ({
  status: "opening",
  generation: 0,
  version: 0,
  rows: [],
  entries: [],
  startProven: false,
  endProven: false,
  loadingStart: false,
  loadingEnd: false,
  empty: false,
  navigating: false,
  firstUnreadKey: null,
  missingKey: null,
  landing: null,
  isAtEnd: false,
  awayFromEnd: false,
});

interface ComposeSnapshotOptions<TRow, TCursor> {
  current: ChatGeneration<TRow, TCursor> | null;
  pendingFailed: boolean;
  navigating: boolean;
  version: number;
  rows: readonly TRow[];
  entries: readonly ChatRowEntry<TRow>[];
  firstUnreadKey: string | null;
  missingKey: string | null;
  landing: ChatLanding | null;
  scroll: ChatScrollState;
}

const statusOf = (ready: boolean, failed: boolean): ChatWindowStatus => {
  if (ready) return "ready";
  return failed ? "error" : "opening";
};

export const composeSnapshot = <TRow, TCursor>({
  current,
  pendingFailed,
  navigating,
  version,
  rows,
  entries,
  firstUnreadKey,
  missingKey,
  landing,
  scroll,
}: ComposeSnapshotOptions<TRow, TCursor>) => {
  const ready = current !== null;
  const startProven = current?.startProven ?? false;
  const endProven = current?.endProven ?? false;
  const veiled = landing?.veiled ?? false;

  return {
    status: statusOf(ready, pendingFailed),
    generation: current?.id ?? 0,
    version,
    rows,
    entries,
    startProven,
    endProven,
    loadingStart: current?.loadingStart ?? false,
    loadingEnd: current?.loadingEnd ?? false,
    empty: ready && rows.length === 0 && startProven && endProven,
    navigating: ready && navigating,
    firstUnreadKey,
    missingKey,
    landing,
    isAtEnd: ready && endProven && isAtBottom(scroll.metrics),
    awayFromEnd:
      ready && !veiled && rows.length > 0 && (!endProven || isAwayFromBottom(scroll.metrics)),
  };
};

export const sameSnapshot = <TRow>(a: ChatWindowSnapshot<TRow>, b: ChatWindowSnapshot<TRow>) =>
  (Object.keys(a) as (keyof ChatWindowSnapshot<TRow>)[]).every((key) => a[key] === b[key]);
