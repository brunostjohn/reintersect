import type { JSONContent } from "@tiptap/core";
import type { ChatNeighbour } from "./chatGrouping";
import type { ChatMessageRow, ChatRow, ChatSystemEvent } from "./types";
import { Array } from "effect";
import { runCardNeeded } from "@/components/chat/rows/runCard";
import { trayHeight } from "@/components/chat/tray/trayHeight";
import { charsPerLine, chatBodyHeight, runLines } from "./chatBodySize";
import { continuesChatGroup, startsChatDay } from "./chatGrouping";
import { CHAT_SIZE } from "./chatSize";

const smallLines = (text: string, width: number) =>
  runLines(text.length, charsPerLine(width, CHAT_SIZE.smallCharPx));

const contentWidthOf = (width: number) => Math.max(0, width - CHAT_SIZE.gutter);

const reactionsHeight = (groups: number, width: number) => {
  if (groups === 0) return 0;

  const rows = Math.ceil(
    (groups * CHAT_SIZE.reactionChip + CHAT_SIZE.reactionAdd) /
      Math.max(CHAT_SIZE.reactionChip, width + CHAT_SIZE.reactionGap),
  );

  return CHAT_SIZE.reactionRow + Math.max(0, rows - 1) * CHAT_SIZE.reactionWrap;
};

const hintHeight = (answer: string, width: number) =>
  CHAT_SIZE.slotGap + smallLines(answer, width) * CHAT_SIZE.smallLine + CHAT_SIZE.hintChrome;

export interface ChatMessageSizeOptions {
  readonly row: ChatMessageRow;
  readonly grouped: boolean;
  readonly width: number;
  readonly extras?: boolean;
  readonly hint?: boolean;
}

export const chatMessageSize = ({
  row,
  grouped,
  width,
  extras = false,
  hint = row.hint !== null,
}: ChatMessageSizeOptions) => {
  const contentWidth = contentWidthOf(width);
  const bodyWidth = row.isGif ? Math.min(CHAT_SIZE.gifWidth, contentWidth) : contentWidth;
  const column =
    (row.content === null ? 0 : chatBodyHeight(row.content, bodyWidth)) +
    (row.editedAt === null ? 0 : CHAT_SIZE.edited) +
    (runCardNeeded(row) ? CHAT_SIZE.runCard : 0) +
    (row.attachments.length === 0
      ? 0
      : CHAT_SIZE.trayGap + trayHeight(row.attachments, contentWidth)) +
    (hint && row.hint !== null ? hintHeight(row.hint.answer, contentWidth) : 0) +
    (extras ? CHAT_SIZE.slotGap + CHAT_SIZE.extras : 0) +
    reactionsHeight(row.reactions.length, contentWidth);
  const reply = row.replyTo === null ? 0 : CHAT_SIZE.replyLine;

  return grouped
    ? CHAT_SIZE.surfaceGrouped + reply + column
    : CHAT_SIZE.surface + reply + Math.max(CHAT_SIZE.avatar, CHAT_SIZE.header + column);
};

const systemHeight = (event: ChatSystemEvent) => {
  if (event.kind === "moveLink") return CHAT_SIZE.moveLink;

  return event.kind === "unsupported" ? CHAT_SIZE.unsupported : CHAT_SIZE.callFrame;
};

const holdsRichBlocks = (content: JSONContent) =>
  Array.some(content.content ?? [], (node) => node.type !== "paragraph");

const proactiveHeight = (row: ChatMessageRow, width: number) => {
  const bodyWidth = Math.max(0, width - CHAT_SIZE.proactiveInset);

  if (row.content !== null && holdsRichBlocks(row.content)) {
    return CHAT_SIZE.proactive - CHAT_SIZE.smallLine + chatBodyHeight(row.content, bodyWidth);
  }

  return CHAT_SIZE.proactive + (smallLines(row.plainText, bodyWidth) - 1) * CHAT_SIZE.smallLine;
};

export interface ChatRowSizeOptions {
  readonly row: ChatRow;
  readonly previous: ChatNeighbour;
  readonly firstUnread: boolean;
  readonly width: number;
  readonly extras?: boolean;
  readonly hint?: boolean;
}

const rowBodySize = ({ row, previous, firstUnread, width, extras, hint }: ChatRowSizeOptions) => {
  if (row.kind === "anchor") {
    return CHAT_SIZE.anchor + reactionsHeight(row.reactions.length, contentWidthOf(width));
  }
  if (row.kind === "call") return CHAT_SIZE.callFrame;
  if (row.kind === "system") return systemHeight(row.event);
  if (row.proactive !== null) return proactiveHeight(row, width);

  return chatMessageSize({
    row,
    grouped: continuesChatGroup({ row, previous, mark: "none", firstUnread }),
    width,
    extras,
    hint,
  });
};

export const chatRowSize = (options: ChatRowSizeOptions) =>
  (Number(startsChatDay(options)) + Number(options.firstUnread)) * CHAT_SIZE.divider +
  rowBodySize(options);
