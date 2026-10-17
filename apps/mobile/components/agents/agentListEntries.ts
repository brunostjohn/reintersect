import { startOfDay } from "@/components/notifications/inboxTime";

export type RecencyGroup = "today" | "yesterday" | "thisWeek" | "earlier";

interface RecencyFacts {
  readonly id: string;
  readonly lastMessageAt: number;
}

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

export const recencyGroupOf = (time: number, now: number): RecencyGroup => {
  const today = startOfDay(now);

  if (time >= today) return "today";
  if (time >= today - DAY_MS) return "yesterday";
  if (time >= today - (WEEK_DAYS - 1) * DAY_MS) return "thisWeek";

  return "earlier";
};

export interface AgentListGroupEntry {
  readonly kind: "group";
  readonly key: string;
  readonly group: RecencyGroup;
  readonly first: boolean;
}

export interface AgentListRowEntry<Row> {
  readonly kind: "row";
  readonly key: string;
  readonly conversation: Row;
}

export type AgentListEntry<Row> = AgentListGroupEntry | AgentListRowEntry<Row>;

export const buildAgentListEntries = <Row extends RecencyFacts>(
  conversations: readonly Row[],
  now: number,
) =>
  conversations.flatMap((conversation, index): AgentListEntry<Row>[] => {
    const group = recencyGroupOf(conversation.lastMessageAt, now);
    const previous = conversations[index - 1];
    const row: AgentListRowEntry<Row> = { kind: "row", key: conversation.id, conversation };

    if (previous !== undefined && recencyGroupOf(previous.lastMessageAt, now) === group) {
      return [row];
    }

    return [{ kind: "group", key: `group:${group}`, group, first: index === 0 }, row];
  });
