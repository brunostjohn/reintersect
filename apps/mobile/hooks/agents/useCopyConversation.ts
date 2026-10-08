import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { AGENT_CONVERSATION_EVENTS_PAGE_SIZE, mutators, queries } from "@reintersect/zero";
import { Duration, Effect } from "effect";
import { useRouter } from "expo-router";
import { useState } from "react";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { showToast } from "@/lib/toast";

const FORK_SUCCESS_DURATION = Duration.seconds(1);
const DESTINATION_TTL = "5m";

type CopyPhase = "idle" | "pending" | "success";

export const useCopyConversation = (conversationId: string | undefined) => {
  const zero = useZero();
  const router = useRouter();
  const [phase, setPhase] = useState<CopyPhase>("idle");

  const start = (throughAssistantMessageId?: string) => {
    if (conversationId === undefined || phase !== "idle") return;

    const newConversationId = createId();
    const warm = [
      zero.preload(queries.ai.conversation({ id: newConversationId }), { ttl: DESTINATION_TTL }),
      zero.preload(
        queries.ai.conversationEvents({
          conversationId: newConversationId,
          dir: "backward",
          limit: AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
          start: null,
        }),
        { ttl: DESTINATION_TTL },
      ),
    ];
    const settle = (ok: boolean) => {
      for (const { cleanup } of warm) cleanup();
      return ok;
    };
    const copied = awaitAgentMutation(
      zero.mutate(
        mutators.ai.copyConversation({
          sourceConversationId: conversationId,
          newConversationId,
          participantId: createId(),
          readStateId: createId(),
          ...(throughAssistantMessageId === undefined ? {} : { throughAssistantMessageId }),
        }),
      ),
    ).then(
      () => settle(true),
      () => settle(false),
    );

    setPhase("pending");
    return { newConversationId, copied };
  };

  const fail = (title: string) => {
    setPhase("idle");
    showToast({ kind: "error", title, detail: m.common_feedback_please_try_again() });
  };

  const open = (newConversationId: string, title: string) => {
    router.push({ pathname: "/agent/[id]", params: { id: newConversationId } });
    showToast({ kind: "success", title });
    setPhase("idle");
  };

  const copy = async () => {
    const started = start();
    if (started === undefined) return;

    showToast({
      kind: "loading",
      title: m.agents_copy_conversation_pending(),
      until: started.copied,
    });
    if (!(await started.copied)) return fail(m.agents_copy_conversation_failed());
    open(started.newConversationId, m.agents_copy_conversation_opened());
  };

  const fork = async (assistantMessageId: string) => {
    const started = start(assistantMessageId);
    if (started === undefined) return;
    if (!(await started.copied)) return fail(m.agents_fork_conversation_failed());

    setPhase("success");
    await Effect.runPromise(Effect.sleep(FORK_SUCCESS_DURATION));
    open(started.newConversationId, m.agents_fork_opened());
  };

  return {
    isPending: phase !== "idle",
    isSuccess: phase === "success",
    copy: () => void copy(),
    fork: (assistantMessageId: string) => void fork(assistantMessageId),
  };
};
