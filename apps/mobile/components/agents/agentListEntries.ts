import { inboxDayLabel, startOfDay } from "@/components/notifications/inboxTime";

interface DayFacts {
  readonly id: string;
  readonly lastMessageAt: number;
}

export interface AgentListDayEntry {
  readonly kind: "day";
  readonly key: string;
  readonly label: string;
  readonly first: boolean;
}

export interface AgentListRowEntry<Row> {
  readonly kind: "row";
  readonly key: string;
  readonly conversation: Row;
  readonly divided: boolean;
}

export type AgentListEntry<Row> = AgentListDayEntry | AgentListRowEntry<Row>;

export const buildAgentListEntries = <Row extends DayFacts>(
  conversations: readonly Row[],
  now: number,
) =>
  conversations.flatMap((conversation, index): AgentListEntry<Row>[] => {
    const previous = conversations[index - 1];
    const sameDay =
      previous !== undefined &&
      startOfDay(previous.lastMessageAt) === startOfDay(conversation.lastMessageAt);
    const row: AgentListRowEntry<Row> = {
      kind: "row",
      key: conversation.id,
      conversation,
      divided: sameDay,
    };

    if (sameDay) return [row];

    return [
      {
        kind: "day",
        key: `day:${conversation.id}`,
        label: inboxDayLabel(conversation.lastMessageAt, now),
        first: index === 0,
      },
      row,
    ];
  });
