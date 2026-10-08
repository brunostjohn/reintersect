import type { ThreadTargetState } from "@/components/posts/postContext";
import type { ConversationViewportOptions } from "@/components/posts/useConversationViewport";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadedReplyTail, shouldFollow } from "@/components/posts/replyFollowPosition";
import { useConversationViewport } from "@/components/posts/useConversationViewport";
import { captureMobileEvent } from "@/lib/analytics";

export const SENT_REPLY_NOTICE_MS = 10_000;
export const THREAD_RETURN_REENGAGE_PT = 100;
const FOLLOW_START_TIMEOUT_MS = 10_000;

type FollowSource = "reply" | "target_pill" | "scroll_return";

interface FollowRequest {
  postId: string;
  targetId: string | null;
  interaction: number;
  started: boolean;
  waitingAfter?: string;
}

interface SentReply {
  id: string;
  postId: string;
  targetId: string | null;
}

interface ThreadFollowOptions extends ConversationViewportOptions {
  postId: string;
  teamId: string | undefined;
  thread: ThreadTargetState;
  exhausted: boolean;
  requestMore: () => void;
}

export const useThreadFollow = (options: ThreadFollowOptions) => {
  const { postId, teamId, thread, events, exhausted, requestMore } = options;
  const { threadTarget, threadSignal } = thread;
  const targetId = threadTarget?.commentId ?? null;
  const [request, setRequest] = useState<FollowRequest>();
  const [ownReply, setOwnReply] = useState<string>();
  const [sentReply, setSentReply] = useState<SentReply>();
  const [followingKey, setFollowingKey] = useState<string | null>(null);
  const [interaction, setInteraction] = useState(0);
  const [settled, setSettled] = useState(0);
  const returnPending = useRef(false);
  const handledSignal = useRef(threadSignal);
  const viewport = useConversationViewport(options, {
    onReaderInput: () => {
      returnPending.current = false;
      setInteraction((count) => count + 1);
      setFollowingKey(null);
    },
    onReaderSettle: () => {
      returnPending.current = true;
      setSettled((count) => count + 1);
    },
    onWatchVisible: () => setSentReply(undefined),
    watchKey: sentReply?.id,
  });

  const selected =
    request !== undefined && request.postId === postId && request.targetId === targetId;
  const active =
    selected && request.interaction === interaction && (!request.started || followingKey !== null);
  const loadedTail = loadedReplyTail({ provenEnd: exhausted, rootId: targetId, rows: events });
  const [tail, tailDetails] = useQuery(
    selected &&
      targetId !== null &&
      teamId !== undefined &&
      queries.events.threadReplyTail({ postId, rootReplyId: targetId, teamId }),
    { ttl: "none" },
  );
  const queriedTail = tailDetails.type === "complete" ? tail : undefined;
  const destination =
    queriedTail && (!loadedTail || queriedTail.sortPath >= loadedTail.sortPath)
      ? queriedTail
      : loadedTail;
  const destinationKey = destination?.replyId ?? undefined;
  const destinationSortPath = destination?.sortPath;
  const tailMissing = tailDetails.type === "complete" && !tail?.replyId;

  const start = useCallback(
    (source: FollowSource) => {
      if (targetId === null && source !== "scroll_return") return;
      setFollowingKey(null);
      setOwnReply(undefined);
      setRequest({
        interaction,
        postId,
        started: false,
        targetId,
        waitingAfter: source === "scroll_return" ? destinationSortPath : undefined,
      });
      captureMobileEvent("post_thread_follow_requested", { post_id: postId, source });
    },
    [destinationSortPath, interaction, postId, targetId],
  );

  const reveal = (id: string) => {
    setOwnReply(id);
    setRequest({ interaction, postId, started: true, targetId });
    setFollowingKey(id);
  };

  useEffect(() => {
    if (!request || selected) return;
    setFollowingKey(null);
    setRequest((current) => (current === request ? undefined : current));
    setOwnReply(undefined);
  }, [request, selected]);

  useEffect(() => {
    if (threadSignal === handledSignal.current) return;
    handledSignal.current = threadSignal;
    start("reply");
  }, [start, threadSignal]);

  const guard = destinationKey === ownReply ? undefined : ownReply;
  const guardSortPath =
    guard === undefined
      ? undefined
      : (events.find((row) => row.replyId === guard)?.sortPath ?? null);
  useEffect(() => {
    if (!(active && request && destinationKey && destinationSortPath)) return;
    if (destinationKey === ownReply) setOwnReply(undefined);
    const step = {
      destination: { key: destinationKey, sortPath: destinationSortPath },
      followingKey,
      guardSortPath,
      waitingAfter: request.waitingAfter,
    };
    if (!shouldFollow(step)) return;
    setOwnReply(undefined);
    setFollowingKey(destinationKey);
    setRequest({ ...request, started: true, waitingAfter: undefined });
  }, [active, destinationKey, destinationSortPath, followingKey, guardSortPath, ownReply, request]);

  useEffect(() => {
    if (!active || request?.started || request?.waitingAfter) return;
    const fail = () => {
      setFollowingKey(null);
      setRequest(undefined);
    };

    if (tailDetails.type === "error" || tailMissing) {
      fail();
      return;
    }
    if (tailDetails.type === "complete") return;
    const timer = setTimeout(fail, FOLLOW_START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [active, request?.started, request?.waitingAfter, tailDetails.type, tailMissing]);

  useEffect(() => {
    if (settled === 0 || !returnPending.current) return;
    returnPending.current = false;
    const current = viewport.measure();
    const position = viewport.placement(destinationKey);
    if (!(selected && !active && position && current)) return;
    if (Math.abs(position.offset - current.offset) <= THREAD_RETURN_REENGAGE_PT) {
      start("scroll_return");
    }
  }, [active, destinationKey, selected, settled, start, viewport]);

  useEffect(() => {
    if (!sentReply) return;
    const moved = sentReply.postId !== postId || sentReply.targetId !== targetId;
    if (moved || viewport.placement(sentReply.id)?.visible) setSentReply(undefined);
  }, [postId, sentReply, targetId, viewport]);

  useEffect(() => {
    if (!sentReply) return;
    const timer = setTimeout(() => setSentReply(undefined), SENT_REPLY_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [sentReply]);

  useEffect(() => {
    if (followingKey === null) return;
    if (!viewport.hasRow(followingKey)) {
      if (!exhausted) requestMore();
      return;
    }
    const position = viewport.placement(followingKey, { estimated: true });
    if (position) viewport.scrollTo(position.offset);
  }, [exhausted, followingKey, requestMore, viewport]);

  const created = (replyId: string, replyTargetId: string | null) => {
    if (replyTargetId !== targetId) return;
    const previous = loadedReplyTail({
      excludeId: replyId,
      provenEnd: exhausted,
      rootId: targetId,
      rows: events,
    });
    const newest =
      targetId !== null &&
      queriedTail &&
      queriedTail.replyId !== replyId &&
      (!previous || queriedTail.sortPath >= previous.sortPath)
        ? queriedTail
        : previous;
    const current = viewport.measure();
    const nearEmptyPost =
      targetId === null &&
      exhausted &&
      !previous &&
      (current === undefined || current.maxOffset - current.offset <= current.bottom - current.top);
    if (
      active ||
      viewport.placement(replyId)?.nearby ||
      viewport.placement(newest?.replyId ?? newest?.id)?.nearby ||
      nearEmptyPost
    ) {
      setSentReply(undefined);
      reveal(replyId);
      return;
    }
    setSentReply({ id: replyId, postId, targetId });
    captureMobileEvent("post_sent_reply_reveal_offered", { post_id: postId, reply_id: replyId });
  };

  return {
    created,
    interrupt: () => {
      setInteraction((count) => count + 1);
      setFollowingKey(null);
    },
    listProps: viewport.listProps,
    resume: () => start("target_pill"),
    viewSentReply: sentReply
      ? () => {
          setSentReply(undefined);
          reveal(sentReply.id);
          captureMobileEvent("post_sent_reply_reveal_requested", {
            post_id: postId,
            reply_id: sentReply.id,
          });
        }
      : undefined,
  };
};
