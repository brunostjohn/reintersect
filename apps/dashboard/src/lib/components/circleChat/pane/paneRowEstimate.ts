import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatMessageRow, StatusHistoryItem } from "$lib/components/circleChat/types";
import type { PaneOpening } from "./paneRows";
import { Array, Option } from "effect";
import { textBesideBlocks } from "$lib/components/circleChat/chat/blockEstimate";
import { continuesChatGroup } from "$lib/components/circleChat/chat/chatGrouping";
import { integrationBlocksPx } from "$lib/components/circleChat/chat/chatRowEstimate";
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

export const PANE_ROW_PX = {
  message: 51,
  grouped: 25,
  replyLine: 20,
  reactions: 38,
  line: 21,
  divider: 40,
  extras: 28,
} as const;

const CHAR_PX = 6.6;
const TEXT_INSET_PX = 76;

type PaneEvent = CircleChatPaneEventRow;

interface PaneRowEstimatesOptions {
  readonly events: ReadonlyArray<PaneEvent>;
  readonly messageOf: (event: PaneEvent) => ChatMessageRow | null;
  readonly keyOf: (event: PaneEvent) => string;
  readonly history: ReadonlyArray<StatusHistoryItem>;
  readonly opening: PaneOpening | null;
  readonly provenStart: boolean;
  readonly provenEnd: boolean;
  readonly listWidth: number;
  readonly hasExtras?: (key: string) => boolean;
}

const lineCount = (text: string, listWidth: number) => {
  const width = listWidth - TEXT_INSET_PX;
  if (width <= 0) return 1;

  return Array.reduce(
    text.split("\n"),
    0,
    (lines, paragraph) => lines + Math.max(1, Math.ceil((paragraph.length * CHAR_PX) / width)),
  );
};

const variableHeight = (message: ChatMessageRow) =>
  message.attachments.length > 0 ||
  message.isGif ||
  message.run !== null ||
  message.proactive !== null ||
  message.hint !== null;

export const paneRowEstimates = ({
  events,
  messageOf,
  keyOf,
  history,
  opening,
  provenStart,
  provenEnd,
  listWidth,
  hasExtras,
}: PaneRowEstimatesOptions) => {
  const neighbourAt = (index: number, proven: boolean) => {
    const event = events[index];
    if (event !== undefined) return event;

    return proven ? undefined : null;
  };

  const quietAround = (event: PaneEvent, index: number) => {
    const previous = neighbourAt(index - 1, provenStart);
    const next = neighbourAt(index + 1, provenEnd);
    const decisionTimes = decisionTimesAround({ event, previous, next });
    const around = statusChangesAround(history, {
      time: paneEventTime(event),
      previous: paneNeighbourTime(previous),
      next: paneNeighbourTime(next),
    });

    return (
      withoutDecisionEchoes(around.before, decisionTimes).length === 0 &&
      withoutDecisionEchoes(around.after, decisionTimes).length === 0
    );
  };

  const previousMessageOf = (previous: PaneEvent | null | undefined) => {
    if (previous === null) return null;

    return Option.getOrUndefined(
      Option.flatMap(
        Option.filter(Option.fromNullable(previous), (row) => paneEventView(row) === "message"),
        (row) => Option.fromNullable(messageOf(row)),
      ),
    );
  };

  const messageHeight = (message: ChatMessageRow, grouped: boolean) =>
    (grouped ? PANE_ROW_PX.grouped : PANE_ROW_PX.message) +
    (lineCount(textBesideBlocks(message), listWidth) - 1) * PANE_ROW_PX.line +
    integrationBlocksPx(message, PANE_ROW_PX.line) +
    (message.replyTo === null && message.invocation == null ? 0 : PANE_ROW_PX.replyLine) +
    (message.reactions.length === 0 ? 0 : PANE_ROW_PX.reactions);

  const estimate = (event: PaneEvent, index: number) => {
    const previous = neighbourAt(index - 1, provenStart);
    const opens = previous === undefined && opening !== null;
    if (paneEventView(event) !== "message" || opens || !quietAround(event, index)) {
      return Option.none();
    }

    const message = messageOf(event);
    if (message === null || variableHeight(message)) return Option.none();

    const startsDay = startsPaneDay({
      time: paneEventShownTime(event),
      previous: paneNeighbourShownTime(previous),
    });
    const grouped =
      !startsDay &&
      continuesChatGroup({
        row: message,
        previous: previousMessageOf(previous),
        mark: "none",
        firstUnread: false,
      });

    return Option.some(
      (startsDay ? PANE_ROW_PX.divider : 0) +
        messageHeight(message, grouped) +
        (hasExtras?.(keyOf(event)) === true ? PANE_ROW_PX.extras : 0),
    );
  };

  return new Map(
    Array.filterMap(events, (event, index) =>
      Option.map(estimate(event, index), (height) => [keyOf(event), height] as const),
    ),
  );
};
