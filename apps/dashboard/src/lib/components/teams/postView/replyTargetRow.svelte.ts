import type { ConversationEvent } from "./types";
import { m } from "@reintersect/copy/messages";
import { actorDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

interface ReplyTargetRowOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly targetId: string | null;
  readonly loadedTarget: ConversationEvent | undefined;
}

export const useReplyTargetRow = (options: () => ReplyTargetRowOptions) => {
  const target = useZeroQuery(() => {
    const { postId, teamId, targetId } = options();

    return targetId
      ? queries.events.conversationEventByRowKey({ postId, teamId, rowKey: targetId })
      : undefined;
  });
  const row = $derived.by(() => {
    const { targetId, loadedTarget } = options();

    if (!target.stale && target.complete && !target.current?.reply) return undefined;
    if (!target.stale && target.current?.replyId === targetId) return target.current;
    if (loadedTarget?.replyId === targetId) return loadedTarget;
    return undefined;
  });
  const pending = $derived(options().targetId !== null && !row?.reply);
  const error = $derived(options().targetId !== null && target.error !== undefined);
  const unavailable = $derived(
    options().targetId !== null &&
      !target.stale &&
      target.complete &&
      !target.error &&
      !target.current?.reply,
  );
  const name = $derived.by(() => {
    const author = row?.reply?.author;
    return author?.member?.user?.firstName?.trim() || actorDisplayName(author, "");
  });
  const label = $derived.by(() => {
    if (error) return m.circles_reply_target_load_failed();
    return name ? m.circles_reply_target_named_thread({ name }) : m.circles_reply_target_thread();
  });

  return {
    get row() {
      return row;
    },
    get pending() {
      return pending;
    },
    get error() {
      return error;
    },
    get unavailable() {
      return unavailable;
    },
    get name() {
      return name;
    },
    get label() {
      return label;
    },
  };
};
