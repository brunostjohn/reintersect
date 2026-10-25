import type { StatusHistoryItem } from "$lib/components/circleChat/types";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { Array, Match, Option, Order } from "effect";
import { sameLocalDay } from "$lib/components/circleChat/chat/chatGrouping";

export const PANE_ITEM_SIZE = 51;

export const DECISION_ECHO_MS = 5 * 60_000;

const DECISION_EVENT_KINDS = new Set(["postResolved", "postDecisionUpdated"]);

const PANE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

export type PaneNeighbourTime = number | null | undefined;

export type PaneEventView =
  | "message"
  | "missingMessage"
  | "callTopic"
  | "memoTopic"
  | "decision"
  | "activity";

export interface PaneEventShape {
  readonly id: string;
  readonly kind: string;
  readonly replyId: string | null;
  readonly sortPath: string;
  readonly decisionId?: string | null | undefined;
  readonly reply?:
    | { readonly createdAt: number; readonly saidAt?: number | null | undefined }
    | undefined;
}

interface StatusWindow {
  readonly after: number | null;
  readonly until: number | null;
}

interface StatusAroundOptions {
  readonly time: number;
  readonly previous: PaneNeighbourTime;
  readonly next: PaneNeighbourTime;
}

interface PaneNeighbours {
  readonly event: PaneEventShape;
  readonly previous: PaneEventShape | null | undefined;
  readonly next: PaneEventShape | null | undefined;
}

interface PaneDayOptions {
  readonly time: number;
  readonly previous: PaneNeighbourTime;
}

const byChangedAt = Order.mapInput(
  Order.number,
  ({ status }: StatusHistoryItem) => status.changedAt,
);

export const comparePaneEvents = Order.mapInput(
  Order.string,
  ({ sortPath }: Pick<PaneEventShape, "sortPath">) => sortPath,
);

export const paneRowKey = ({ id, replyId }: Pick<PaneEventShape, "id" | "replyId">) =>
  replyId ?? id;

export const paneTimeLabel = (at: Date | number) => PANE_TIME_FORMAT.format(at);

export const paneMessageEditKey = (messageId: string) => `circle-pane::${messageId}`;

export const paneEventTime = (event: PaneEventShape) => {
  if (event.reply !== undefined) return event.reply.createdAt;

  return isUlid(event.id) ? decodeUlidTime(event.id) : 0;
};

export const paneNeighbourTime = (event: PaneEventShape | null | undefined): PaneNeighbourTime =>
  event == null ? event : paneEventTime(event);

export const paneEventShownTime = (event: PaneEventShape) =>
  event.reply?.saidAt ?? paneEventTime(event);

export const paneNeighbourShownTime = (
  event: PaneEventShape | null | undefined,
): PaneNeighbourTime => (event == null ? event : paneEventShownTime(event));

export const isDecisionEvent = ({ kind, decisionId }: PaneEventShape) =>
  DECISION_EVENT_KINDS.has(kind) && decisionId != null;

export const paneEventView = (event: PaneEventShape) =>
  Match.value(event.kind).pipe(
    Match.when("reply", (): PaneEventView => (event.reply ? "message" : "missingMessage")),
    Match.when("callTopic", (): PaneEventView => "callTopic"),
    Match.when("voiceMemoTopic", (): PaneEventView => "memoTopic"),
    Match.when(
      () => isDecisionEvent(event),
      (): PaneEventView => "decision",
    ),
    Match.orElse((): PaneEventView => "activity"),
  );

const decisionTime = (event: PaneEventShape | null | undefined) =>
  event != null && isDecisionEvent(event) ? Option.some(paneEventTime(event)) : Option.none();

export const decisionTimesAround = ({ event, previous, next }: PaneNeighbours) =>
  Array.getSomes([decisionTime(previous), decisionTime(event), decisionTime(next)]);

export const withoutDecisionEchoes = (
  changes: ReadonlyArray<StatusHistoryItem>,
  decisionTimes: ReadonlyArray<number>,
) =>
  Array.filter(
    changes,
    ({ status }) =>
      status.phase !== "decided" ||
      !Array.some(decisionTimes, (at) => Math.abs(status.changedAt - at) <= DECISION_ECHO_MS),
  );

export const statusChangesIn = (
  history: ReadonlyArray<StatusHistoryItem>,
  { after, until }: StatusWindow,
) =>
  Array.sort(
    Array.filter(
      history,
      ({ previousPhase, status }) =>
        previousPhase !== null &&
        (after === null || status.changedAt > after) &&
        (until === null || status.changedAt <= until),
    ),
    byChangedAt,
  );

export const statusChangesAround = (
  history: ReadonlyArray<StatusHistoryItem>,
  { time, previous, next }: StatusAroundOptions,
) => ({
  before:
    previous === null ? [] : statusChangesIn(history, { after: previous ?? null, until: time }),
  after: next === undefined ? statusChangesIn(history, { after: time, until: null }) : [],
});

export const startsPaneDay = ({ time, previous }: PaneDayOptions) => {
  if (previous === undefined) return true;
  if (previous === null) return false;

  return !sameLocalDay(previous, time);
};
