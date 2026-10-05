import type { ThreadComposerState } from "./threadComposerState.svelte";
import type { ConversationListController, SentReplyNotice, ThreadFollowRequest } from "./types";
import { queries } from "@reintersect/zero";
import { untrack } from "svelte";
import { analytics } from "$lib/analytics";
import { useZeroQuery } from "$lib/components/zero";
import { loadedReplyTail, replyFollowPosition } from "./replyFollowPosition";

export const SENT_REPLY_NOTICE_MS = 10_000;
export const THREAD_RETURN_QUIET_MS = 150;
export const THREAD_RETURN_REENGAGE_PX = 100;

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
        | "spanOf"
        | "viewport"
        | "readerScroll"
      >
    | undefined;
}

export const threadFollow = (options: () => ThreadFollowOptions) => {
  let request = $state<ThreadFollowRequest>();
  let ownReply = $state<string>();
  let sentReply = $state<SentReplyNotice>();
  const controller = $derived(options().controller);
  const targetId = $derived(options().composer.floatingTargetId);
  const focusSignal = $derived(options().composer.floatingFocusSignal);
  const selected = $derived(
    request !== undefined && request.postId === options().postId && request.targetId === targetId,
  );
  const active = $derived(
    request !== undefined &&
      request.postId === options().postId &&
      request.targetId === targetId &&
      request.interaction === controller?.navigationInteraction &&
      (!request.started || controller?.followingKey != null),
  );
  const loadedTail = $derived(loadedReplyTail({ controller, rootId: targetId }));
  const tail = useZeroQuery(
    () =>
      selected && targetId
        ? queries.events.threadReplyTail({
            postId: options().postId,
            teamId: options().teamId,
            rootReplyId: targetId,
          })
        : undefined,
    { ttl: "none" },
  );
  const queriedTail = $derived(
    !tail.stale && tail.complete && !tail.error ? tail.current : undefined,
  );
  const destination = $derived(
    queriedTail && (!loadedTail || queriedTail.sortPath >= loadedTail.sortPath)
      ? queriedTail
      : loadedTail,
  );

  const start = (source: "reply" | "target_pill" | "scroll_return") => {
    if (!controller || (targetId === null && source !== "scroll_return")) return;
    controller.stopFollowing();
    ownReply = undefined;
    request = {
      postId: options().postId,
      targetId,
      interaction: controller.navigationInteraction,
      started: false,
      waitingAfter: source === "scroll_return" ? destination?.sortPath : undefined,
    };
    analytics.capture("post_thread_follow_requested", { post_id: options().postId, source });
  };

  $effect(() => {
    if (focusSignal > 0) untrack(() => start("reply"));
  });
  $effect(() => {
    if (!request || selected) return;
    controller?.stopFollowing();
    request = undefined;
    ownReply = undefined;
  });
  $effect(() => {
    const currentRequest = request;
    if (!(active && controller && currentRequest)) return;
    const key = destination?.replyId;
    if (!key) return;
    if (key === ownReply) ownReply = undefined;
    if (controller.followingKey === key) return;
    if (currentRequest.waitingAfter && destination.sortPath <= currentRequest.waitingAfter) return;
    if (ownReply) {
      const own = controller.loadedRows.find((row) => row.replyId === ownReply);
      if (!own || destination.sortPath < own.sortPath) return;
    }
    untrack(() => {
      ownReply = undefined;
      controller?.followKey(key, {
        id: destination.id,
        sortPath: destination.sortPath,
      });
      request = { ...currentRequest, started: true, waitingAfter: undefined };
    });
  });
  $effect(() => {
    if (!active || request?.started || request?.waitingAfter) return;
    const fail = () => {
      controller?.stopFollowing();
      request = undefined;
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
    const movement = controller?.readerScroll;
    if (!movement) return;

    const returning = untrack(() => {
      if (!selected || active) return undefined;
      const key = destination?.replyId;
      if (!key) return undefined;
      return {
        key,
        postId: options().postId,
        targetId,
        interaction: controller?.navigationInteraction,
      };
    });
    if (!returning) return;

    const timer = setTimeout(() => {
      if (
        returning.postId !== options().postId ||
        returning.targetId !== targetId ||
        active ||
        returning.key !== destination?.replyId ||
        returning.interaction !== controller?.navigationInteraction
      )
        return;
      const position = replyFollowPosition({ controller, key: returning.key });
      const viewport = controller?.viewport;
      if (!(position && viewport)) return;
      if (Math.abs(position.offset - viewport.offset) <= THREAD_RETURN_REENGAGE_PX)
        start("scroll_return");
    }, THREAD_RETURN_QUIET_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const notice = sentReply;
    if (!notice) return;
    if (
      notice.postId !== options().postId ||
      notice.targetId !== targetId ||
      replyFollowPosition({ controller, key: notice.id })?.visible
    ) {
      sentReply = undefined;
      return;
    }
  });
  $effect(() => {
    if (!sentReply) return;
    const timer = setTimeout(() => {
      sentReply = undefined;
    }, SENT_REPLY_NOTICE_MS);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    const list = controller;
    return () => list?.stopFollowing();
  });

  const reveal = (id: string) => {
    if (!controller) return;
    ownReply = id;
    request = {
      postId: options().postId,
      targetId,
      interaction: controller.navigationInteraction,
      started: true,
    };
    controller.followKey(id);
  };

  return {
    get sentReplyId() {
      return sentReply?.id;
    },
    viewSentReply: () => {
      if (!sentReply) return;
      const { id } = sentReply;
      sentReply = undefined;
      reveal(id);
      analytics.capture("post_sent_reply_reveal_requested", {
        post_id: options().postId,
        reply_id: id,
      });
    },
    resume: () => start("target_pill"),
    created: (replyId: string, replyTargetId?: string) => {
      controller?.refresh(replyId, { allowInsert: true });
      if ((replyTargetId ?? null) !== targetId || !controller) return;

      const previous = loadedReplyTail({ controller, rootId: targetId, excludeId: replyId });
      const newest =
        targetId &&
        queriedTail &&
        queriedTail.replyId !== replyId &&
        (!previous || queriedTail.sortPath >= previous.sortPath)
          ? queriedTail
          : previous;
      const position = replyFollowPosition({ controller, key: replyId });
      const tailPosition = replyFollowPosition({ controller, key: newest?.replyId ?? newest?.id });
      const { viewport } = controller;
      const nearEmptyPost =
        targetId === null &&
        controller.provenEnd &&
        !previous &&
        viewport &&
        viewport.maxOffset - viewport.offset <= viewport.bottom - viewport.top;
      if (active || position?.nearby || tailPosition?.nearby || nearEmptyPost) {
        sentReply = undefined;
        reveal(replyId);
        return;
      }

      sentReply = { id: replyId, postId: options().postId, targetId };
      analytics.capture("post_sent_reply_reveal_offered", {
        post_id: options().postId,
        reply_id: replyId,
      });
    },
  };
};
