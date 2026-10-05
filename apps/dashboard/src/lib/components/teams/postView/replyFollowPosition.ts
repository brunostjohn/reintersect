import type { ConversationListController } from "./types";
import { sortPathRootId } from "@reintersect/database/ulid";

interface LoadedReplyTailOptions {
  controller: Pick<ConversationListController, "loadedRows" | "provenEnd"> | undefined;
  rootId: string | null;
  excludeId?: string;
}

export const loadedReplyTail = ({ controller, rootId, excludeId }: LoadedReplyTailOptions) => {
  if (!controller) return undefined;

  const rows = controller.loadedRows.filter((row) => row.replyId !== excludeId);
  if (rootId === null)
    return controller.provenEnd ? rows.findLast((row) => row.replyId && row.reply) : undefined;

  const index = rows.findLastIndex(
    (row) => row.replyId === rootId || row.reply?.repliesToId === rootId,
  );
  const tail = rows[index];
  if (!(tail?.reply && tail.replyId)) return undefined;

  const next = rows[index + 1];
  const boundary = next && sortPathRootId(next.sortPath) !== sortPathRootId(tail.sortPath);
  return boundary || (index === rows.length - 1 && controller.provenEnd) ? tail : undefined;
};

interface ReplyFollowPositionOptions {
  controller: Pick<ConversationListController, "spanOf" | "viewport"> | undefined;
  key: string | undefined;
}

export const replyFollowPosition = ({ controller, key }: ReplyFollowPositionOptions) => {
  const viewport = controller?.viewport;
  const span = key === undefined ? undefined : controller?.spanOf(key);
  if (!(viewport && span)) return undefined;

  const height = Math.max(0, viewport.bottom - viewport.top);
  const offset = Math.max(
    0,
    Math.min(viewport.offset + span.end - viewport.bottom, viewport.maxOffset),
  );
  const visible =
    (span.start >= viewport.top && span.end <= viewport.bottom) ||
    (span.size > height && span.start <= viewport.top && span.end >= viewport.bottom);
  return {
    offset,
    visible,
    nearby: visible || Math.abs(offset - viewport.offset) <= height,
  };
};
