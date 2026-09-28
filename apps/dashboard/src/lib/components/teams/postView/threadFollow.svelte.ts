import type { ThreadComposerState } from "./threadComposerState.svelte";
import type { ConversationListController, ThreadFollowRequest } from "./types";
import { m } from "@reintersect/copy/messages";
import { sortPathRootId } from "@reintersect/database/ulid";
import { queries } from "@reintersect/zero";
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { useZeroQuery } from "$lib/components/zero";

interface ThreadFollowOptions {
  postId: string;
  teamId: string;
  composer: ThreadComposerState;
  controller:
    | Pick<
        ConversationListController,
        | "loadedRows"
        | "provenEnd"
        | "navigationInteraction"
        | "followingKey"
        | "followKey"
        | "stopFollowing"
        | "refresh"
        | "ensureVisible"
      >
    | undefined;
}

export const threadFollow = (options: () => ThreadFollowOptions) => {
  let request = $state<ThreadFollowRequest>();
  const controller = $derived(options().controller);
  const targetId = $derived(options().composer.floatingTargetId);
  const focusSignal = $derived(options().composer.floatingFocusSignal);
  const active = $derived(
    request !== undefined &&
      request.postId === options().postId &&
      request.targetId === targetId &&
      request.interaction === controller?.navigationInteraction &&
      (!request.started || controller?.followingKey != null),
  );
  const loadedTail = $derived.by(() => {
    if (!(active && controller)) return undefined;
    const rows = controller.loadedRows;
    const index = rows.findLastIndex(
      (row) => row.replyId === targetId || row.reply?.repliesToId === targetId,
    );
    const tail = rows[index];
    if (!(tail?.reply && tail.replyId)) return undefined;
    const next = rows[index + 1];
    const boundary = next && sortPathRootId(next.sortPath) !== sortPathRootId(tail.sortPath);
    return boundary || (index === rows.length - 1 && controller.provenEnd) ? tail : undefined;
  });
  const tail = useZeroQuery(
    () =>
      active && targetId
        ? queries.events.threadReplyTail({
            postId: options().postId,
            teamId: options().teamId,
            rootReplyId: targetId,
          })
        : undefined,
    { ttl: "none" },
  );

  const start = (source: "reply" | "target_pill") => {
    if (!(controller && targetId)) return;
    controller.stopFollowing();
    request = {
      postId: options().postId,
      targetId,
      interaction: controller.navigationInteraction,
      started: false,
    };
    analytics.capture("post_thread_follow_requested", { post_id: options().postId, source });
  };

  $effect(() => {
    if (focusSignal > 0) untrack(() => start("reply"));
  });
  $effect(() => {
    if (!request || active) return;
    if (request.targetId !== targetId || request.postId !== options().postId)
      controller?.stopFollowing();
    request = undefined;
  });
  $effect(() => {
    if (!(active && controller && request)) return;
    const queriedTail = !tail.stale && tail.complete && !tail.error ? tail.current : undefined;
    const destination =
      queriedTail && (!loadedTail || queriedTail.sortPath >= loadedTail.sortPath)
        ? queriedTail
        : loadedTail;
    const key = destination?.replyId;
    if (!key || controller.followingKey === key) return;
    untrack(() => {
      controller?.followKey(key, {
        id: destination.id,
        sortPath: destination.sortPath,
      });
      if (request) request = { ...request, started: true };
    });
  });
  $effect(() => {
    if (!active) return;
    const fail = () => {
      controller?.stopFollowing();
      request = undefined;
      toast.error(m.circles_thread_follow_failed());
    };
    if (!tail.stale && (tail.error || (tail.complete && !tail.current?.replyId))) {
      fail();
      return;
    }
    if (tail.complete && !tail.stale) return;
    const timeout = setTimeout(fail, 10_000);
    return () => clearTimeout(timeout);
  });
  $effect(() => {
    const list = controller;
    return () => list?.stopFollowing();
  });

  return {
    resume: () => start("target_pill"),
    created: (replyId: string, replyTargetId?: string) => {
      controller?.refresh(replyId, { allowInsert: true });
      if ((replyTargetId ?? null) === targetId && !active) controller?.ensureVisible(replyId);
    },
  };
};
