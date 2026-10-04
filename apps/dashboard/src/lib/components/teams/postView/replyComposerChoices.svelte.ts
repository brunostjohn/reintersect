import type { ConnectInternalChoice, ConnectThreadAnswer } from "$lib/components/connect/types";
import { queries } from "@reintersect/zero";
import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
import { watch } from "runed";
import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
import {
  connectComposerInternal,
  connectComposerLive,
  connectComposerLock,
  connectComposerReach,
  connectThreadAnswer,
} from "$lib/components/connect/connectComposer";
import { INTERNAL_REPLY_HOTKEY } from "$lib/components/connect/InternalReplyToggle.svelte";
import { useZeroQuery } from "$lib/components/zero";

type ComposerReachOptions = Parameters<typeof connectComposerReach>[0];

interface ReplyComposerChoicesOptions extends Omit<ComposerReachOptions, "live"> {
  readonly teamId: string;
  readonly external: boolean;
  readonly targetId: string | null;
  readonly mentionsAgent: boolean;
}

export const useReplyComposerChoices = (options: () => ReplyComposerChoicesOptions) => {
  const circleConnection = useCircleConnection(() => options().teamId);
  const reach = $derived(
    connectComposerReach({
      live: connectComposerLive({
        external: options().external,
        complete: circleConnection.complete,
        live: circleConnection.identity?.live,
      }),
      root: options().root,
      target: options().target,
    }),
  );
  const thread = useZeroQuery(() => {
    const { targetId } = options();
    return reach === "shared" && targetId !== null
      ? queries.replies.replyById({ id: targetId })
      : undefined;
  });
  const threadAnswer = $derived.by(() => {
    const { current, stale, complete } = thread;
    if (stale || current === undefined || current.id !== options().targetId) return undefined;

    const answer = connectThreadAnswer(current);
    return answer.agentAnswered || complete ? answer : undefined;
  });

  let decidedAnswer = $state<ConnectThreadAnswer>();
  let choice = $state<ConnectInternalChoice>();
  let resolveOnSend = $state(false);

  watch.pre([() => options().targetId, () => threadAnswer], ([targetId, answer], [previous]) => {
    if (targetId !== previous || decidedAnswer === undefined) decidedAnswer = answer;
  });

  const decision = $derived(
    connectComposerInternal({
      reach,
      targetId: options().targetId,
      answer: decidedAnswer,
      choice,
      resolveOnSend,
    }),
  );
  const canMarkInternal = $derived(reach !== "local");
  const internalLock = $derived(
    connectComposerLock({ reach, mentionsAgent: options().mentionsAgent }),
  );
  const resolveLocked = $derived(internalLock !== undefined);
  const counterpart = $derived(
    canMarkInternal ? circleConnection.identity?.counterpart : undefined,
  );
  const internalOn = $derived(reach === "shared" && decision.internal);
  const resolving = $derived(resolveOnSend && !resolveLocked);

  const setInternal = (next: boolean) => {
    choice = { targetId: options().targetId, internal: next };
    if (next) resolveOnSend = false;
  };
  const setResolveOnSend = (next: boolean) => {
    resolveOnSend = next;
    if (next) choice = { targetId: options().targetId, internal: false };
  };
  const resetInternal = () => {
    choice = undefined;
    decidedAnswer = threadAnswer;
  };
  const restoreInternal = (restored: boolean | undefined) => {
    if (restored === undefined) resetInternal();
    else setInternal(restored);
  };
  const internalHotkey = createHotkeyAttachment(
    INTERNAL_REPLY_HOTKEY,
    () => setInternal(!decision.internal),
    () => ({ enabled: reach === "shared" && internalLock === undefined }),
  );

  return {
    get canMarkInternal() {
      return canMarkInternal;
    },
    get internalLock() {
      return internalLock;
    },
    get resolveLocked() {
      return resolveLocked;
    },
    get counterpart() {
      return counterpart;
    },
    get internal() {
      return decision.internal;
    },
    get internalChoice() {
      return decision.chosen;
    },
    get internalBehindMention() {
      return internalLock === "mention" ? decision.internal : undefined;
    },
    get agentAnswered() {
      return decision.agentAnswered;
    },
    get internalOn() {
      return internalOn;
    },
    get sendsInternal() {
      return reach === "internal" || internalLock === "mention" || internalOn;
    },
    get internalDefault() {
      return decision.agentAnswered && internalLock === undefined;
    },
    get resolving() {
      return resolving;
    },
    internalHotkey,
    setInternal,
    setResolveOnSend,
    resetInternal,
    restoreInternal,
  };
};
