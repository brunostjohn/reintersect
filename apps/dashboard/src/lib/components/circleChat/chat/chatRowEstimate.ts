import type { ChatMessageRow, ChatRow } from "$lib/components/circleChat/types";
import type { ChatNeighbour, ConversationMark } from "./chatGrouping";
import type { ChatStructure } from "./chatStructure";
import { Array, Option } from "effect";
import { estimateContentBlocks } from "./blockEstimate";
import { continuesChatGroup, startsChatDay } from "./chatGrouping";

export const CHAT_ROW_PX = {
  message: 51,
  grouped: 25,
  textLine: 21,
  replyLine: 20,
  reactions: 38,
  edited: 3,
  divider: 40,
  anchor: 144,
  extras: 28,
  moveLink: 30,
} as const;

const reactionsPx = (reactions: ReadonlyArray<unknown>) =>
  reactions.length === 0 ? 0 : CHAT_ROW_PX.reactions;

export const integrationBlocksPx = (
  row: Pick<ChatMessageRow, "content" | "integrationBlocks">,
  textLine: number,
) =>
  Option.match(estimateContentBlocks(row.content, row.integrationBlocks), {
    onNone: () => 0,
    onSome: ({ height, textless }) => height - (textless ? textLine : 0),
  });

interface ChatRowEstimateOptions {
  readonly row: ChatRow;
  readonly previous: ChatNeighbour;
  readonly mark: ConversationMark;
  readonly structure: ChatStructure;
  readonly firstUnread: boolean;
  readonly extras?: boolean;
}

export const estimateChatRow = ({
  row,
  previous,
  mark,
  structure,
  firstUnread,
  extras = false,
}: ChatRowEstimateOptions) => {
  const inline = structure === "inline";
  if (!inline && mark === "label") return null;

  const dividers =
    (Number(startsChatDay({ row, previous })) + Number(firstUnread)) * CHAT_ROW_PX.divider;
  if (row.kind === "anchor") return dividers + CHAT_ROW_PX.anchor + reactionsPx(row.reactions);
  if (row.kind === "system" && row.event.kind === "moveLink") {
    return dividers + CHAT_ROW_PX.moveLink;
  }
  if (row.kind !== "message") return null;
  if (
    row.proactive !== null ||
    row.hint !== null ||
    row.run !== null ||
    row.isGif ||
    row.attachments.length > 0
  ) {
    return null;
  }

  const grouped = continuesChatGroup({ row, previous, mark: inline ? "none" : mark, firstUnread });

  return (
    dividers +
    (grouped ? CHAT_ROW_PX.grouped : CHAT_ROW_PX.message) +
    integrationBlocksPx(row, CHAT_ROW_PX.textLine) +
    (row.replyTo === null && row.invocation == null ? 0 : CHAT_ROW_PX.replyLine) +
    reactionsPx(row.reactions) +
    (row.editedAt === null ? 0 : CHAT_ROW_PX.edited) +
    (extras ? CHAT_ROW_PX.extras : 0)
  );
};

interface ChatRowEstimatesOptions<TEntry> {
  readonly entries: ReadonlyArray<TEntry>;
  readonly viewOf: (entry: TEntry) => ChatRow | null;
  readonly keyOf: (entry: TEntry) => string;
  readonly marks: ReadonlyMap<string, ConversationMark>;
  readonly structure: ChatStructure;
  readonly firstUnreadKey: string | null;
  readonly provenStart: boolean;
  readonly hasExtras?: (key: string) => boolean;
}

export const chatRowEstimates = <TEntry>({
  entries,
  viewOf,
  keyOf,
  marks,
  structure,
  firstUnreadKey,
  provenStart,
  hasExtras,
}: ChatRowEstimatesOptions<TEntry>) => {
  const views = Array.map(entries, (entry) => viewOf(entry));

  const neighbourAt = (index: number) =>
    Option.getOrElse(Array.get(views, index), () => (provenStart ? undefined : null));

  return new Map(
    Array.filterMap(Array.zip(entries, views), ([entry, row], index) => {
      if (row === null) return Option.none();

      const key = keyOf(entry);
      const estimate = estimateChatRow({
        row,
        previous: neighbourAt(index - 1),
        mark: marks.get(key) ?? "none",
        structure,
        firstUnread: key === firstUnreadKey,
        extras: hasExtras?.(key) === true,
      });

      return estimate === null ? Option.none() : Option.some([key, estimate] as const);
    }),
  );
};
