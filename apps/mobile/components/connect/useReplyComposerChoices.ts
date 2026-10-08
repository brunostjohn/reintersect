import type { ConnectInternalChoice, ConnectThreadAnswer } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { useCircleConnectionState } from "./circleConnectionContext";
import {
  connectComposerInternal,
  connectComposerLive,
  connectComposerLock,
  connectComposerReach,
  connectThreadAnswer,
} from "./connectComposer";

interface ReplyComposerChoicesOptions {
  readonly external: boolean;
  readonly root: Parameters<typeof connectComposerReach>[0]["root"];
  readonly targetId: string | null;
  readonly mentionsAgent: boolean;
}

interface DecidedAnswer {
  readonly targetId: string | null;
  readonly answer: ConnectThreadAnswer | undefined;
}

export const useReplyComposerChoices = ({
  external,
  root,
  targetId,
  mentionsAgent,
}: ReplyComposerChoicesOptions) => {
  const connection = useCircleConnectionState();
  const live = connectComposerLive({
    complete: connection.complete,
    external,
    live: connection.identity?.live,
  });
  const [thread, threadDetails] = useQuery(
    live && targetId !== null && queries.replies.replyById({ id: targetId }),
  );
  const target = thread?.id === targetId ? thread : undefined;
  const reach = connectComposerReach({ live, root, target });
  const scanned = target === undefined ? undefined : connectThreadAnswer(target);
  const threadAnswer =
    scanned?.agentAnswered || threadDetails.type === "complete" ? scanned : undefined;

  const [decided, setDecided] = useState<DecidedAnswer>({ answer: threadAnswer, targetId });
  const [choice, setChoice] = useState<ConnectInternalChoice>();
  const redecide =
    decided.targetId !== targetId || (decided.answer === undefined && threadAnswer !== undefined);
  if (redecide) setDecided({ answer: threadAnswer, targetId });

  const decision = connectComposerInternal({
    answer: redecide ? threadAnswer : decided.answer,
    choice,
    reach,
    targetId,
  });
  const internalLock = connectComposerLock({ mentionsAgent, reach });
  const canMarkInternal = reach !== "local";
  const internalOn = reach === "shared" && decision.internal;

  const setInternal = (internal: boolean) => setChoice({ internal, targetId });
  const resetInternal = () => {
    setChoice(undefined);
    setDecided({ answer: threadAnswer, targetId });
  };

  return {
    agentAnswered: decision.agentAnswered,
    canMarkInternal,
    counterpart: canMarkInternal ? connection.identity?.counterpart : undefined,
    internal: decision.internal,
    internalBehindMention: internalLock === "mention" ? decision.internal : undefined,
    internalDefault: decision.agentAnswered && internalLock === undefined,
    internalLock,
    internalOn,
    pending: live && targetId !== null && target === undefined && threadDetails.type === "unknown",
    resetInternal,
    sendsInternal: reach === "internal" || internalLock === "mention" || internalOn,
    setInternal,
  };
};

export type ReplyComposerChoices = ReturnType<typeof useReplyComposerChoices>;
