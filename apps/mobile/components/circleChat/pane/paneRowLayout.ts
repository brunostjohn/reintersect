import type { StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { PaneEventShape } from "./paneTimeline";
import { continuesChatGroup } from "@/components/chat/model/chatGrouping";
import {
  decisionTimesAround,
  paneEventShownTime,
  paneEventTime,
  paneEventView,
  paneNeighbourShownTime,
  paneNeighbourTime,
  startsPaneDay,
  statusChangesAround,
  withoutDecisionEchoes,
} from "./paneTimeline";

interface OpeningTime {
  readonly createdAt: number;
}

interface PaneRowLayoutOptions<E extends PaneEventShape, O extends OpeningTime> {
  readonly event: E;
  readonly previous: E | null | undefined;
  readonly next: E | null | undefined;
  readonly history: ReadonlyArray<StatusHistoryItem>;
  readonly opening: O | null;
  readonly messageOf: (event: E) => ChatMessageRow | null;
}

interface PreviousMessageOptions<E extends PaneEventShape> {
  readonly previous: E | null | undefined;
  readonly headed: boolean;
  readonly messageOf: (event: E) => ChatMessageRow | null;
}

const previousMessageOf = <E extends PaneEventShape>({
  previous,
  headed,
  messageOf,
}: PreviousMessageOptions<E>) => {
  if (headed || previous === undefined) return undefined;
  if (previous === null) return null;
  if (paneEventView(previous) !== "message") return undefined;

  return messageOf(previous) ?? undefined;
};

export const paneRowLayout = <E extends PaneEventShape, O extends OpeningTime>({
  event,
  previous,
  next,
  history,
  opening,
  messageOf,
}: PaneRowLayoutOptions<E, O>) => {
  const view = paneEventView(event);
  const time = paneEventTime(event);
  const shownTime = paneEventShownTime(event);
  const first = previous === undefined;
  const head = first ? opening : null;
  const previousTime = head === null ? paneNeighbourTime(previous) : head.createdAt;
  const previousShownTime = head === null ? paneNeighbourShownTime(previous) : head.createdAt;
  const decisionTimes = decisionTimesAround({ event, previous, next });
  const around = statusChangesAround(history, {
    time,
    previous: previousTime,
    next: paneNeighbourTime(next),
  });
  const before = withoutDecisionEchoes(around.before, decisionTimes);
  const after = withoutDecisionEchoes(around.after, decisionTimes);
  const startsDay = startsPaneDay({ time: shownTime, previous: previousShownTime });
  const message = view === "message" ? messageOf(event) : null;
  const previousMessage = previousMessageOf({ previous, headed: head !== null, messageOf });
  const grouped =
    message !== null &&
    before.length === 0 &&
    !startsDay &&
    continuesChatGroup({
      row: message,
      previous: previousMessage,
      mark: "none",
      firstUnread: false,
    });

  return { view, time, shownTime, first, head, before, after, startsDay, message, grouped };
};
