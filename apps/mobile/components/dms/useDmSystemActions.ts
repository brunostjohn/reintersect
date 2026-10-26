import type { MutatorResult } from "@reintersect/database/zero";
import type { DmCallActions } from "@/components/calls/dm/useDmCallActions";
import type { CallDetail } from "@/components/calls/types";
import type { ChatRowCallbacks } from "@/components/chat/rows/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { CAN_PROMPT_RENAME } from "@/components/agents/agentConversationActions";
import { confirmDestructive } from "@/lib/confirm";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const NOTHING_RESOLVING: ReadonlySet<string> = new Set();

const settleOrToast = (mutate: () => MutatorResult, failure: string) =>
  observeMutation(mutate).confirmed.then((confirmed) => {
    if (!confirmed) showToast({ kind: "error", title: failure });
  });

export const useDmMoveAnswers = () => {
  const zero = useZero();
  const [resolvingMoves, setResolvingMoves] = useState(NOTHING_RESOLVING);

  const answerMove = (moveRequestId: string, approve: boolean) => {
    if (resolvingMoves.has(moveRequestId)) return;

    setResolvingMoves((current) => new Set([...current, moveRequestId]));
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.dm.resolveMove({
          id: moveRequestId,
          approve,
          postId: createId(),
          linkMessageId: createId(),
          conversationId: createId(),
          reverseConversationId: createId(),
          decidedAt: Date.now(),
        }),
      ),
    );
    void outcome.applied.then(() =>
      setResolvingMoves((current) => new Set([...current].filter((id) => id !== moveRequestId))),
    );
    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: m.dm_extras_move_resolve_failed() });
    });
  };

  const onAnswerMove: NonNullable<ChatRowCallbacks["onAnswerMove"]> = (
    { moveRequestId },
    approve,
  ) => answerMove(moveRequestId, approve);

  return { resolvingMoves, answerMove, onAnswerMove };
};

export interface DmSystemCallbacksOptions {
  readonly calls: Pick<DmCallActions, "join" | "callBack" | "openRecap">;
  readonly plannedCall: (callId: string) => CallDetail | undefined;
  readonly onAnswerMove: NonNullable<ChatRowCallbacks["onAnswerMove"]>;
}

export const useDmSystemCallbacks = ({
  calls,
  plannedCall,
  onAnswerMove,
}: DmSystemCallbacksOptions) => {
  const zero = useZero();
  const router = useRouter();

  const renameCall = (callId: string) => {
    const current = (plannedCall(callId)?.title ?? "").trim();

    Alert.prompt(
      m.calls_recap_rename_title({ noun: "call" }),
      [m.calls_recap_rename_description({ noun: "call" }), m.calls_recap_rename_hint()].join(" "),
      [
        { text: m.common_actions_cancel(), style: "cancel" },
        {
          text: m.common_actions_save(),
          isPreferred: true,
          onPress: (value?: string) => {
            const title = (value ?? "").trim().slice(0, CALL_TITLE_MAX_LENGTH).trim();
            if (title === current) return;

            haptics.success();
            void settleOrToast(
              () => zero.mutate(mutators.calls.rename({ callId, title })),
              m.calls_rename_failed({ noun: "call" }),
            );
          },
        },
      ],
      "plain-text",
      current,
    );
  };

  const callbacks: Pick<
    ChatRowCallbacks,
    | "onJoinDmCall"
    | "onCallBack"
    | "onOpenDmRecap"
    | "onAnswerRsvp"
    | "onRenameCall"
    | "onMoveCall"
    | "onCancelCall"
    | "onAnswerMove"
    | "onOpenMovedConversation"
  > = {
    onJoinDmCall: ({ callId }) => calls.join(callId),
    onCallBack: () => calls.callBack(),
    onOpenDmRecap: ({ callId }) => calls.openRecap(callId),
    onAnswerRsvp: ({ callId }, response) => {
      haptics.select();
      void settleOrToast(
        () => zero.mutate(mutators.calls.rsvp({ callId, response })),
        m.calls_rsvp_failed(),
      );
    },
    onRenameCall: CAN_PROMPT_RENAME ? ({ callId }) => renameCall(callId) : undefined,
    onMoveCall: ({ callId }) => router.push({ pathname: "/call/schedule", params: { callId } }),
    onCancelCall: ({ callId }) =>
      confirmDestructive({
        title: m.mobile_calls_cancel_confirm_title(),
        confirmLabel: m.calls_recap_menu_cancel_call({ noun: "call" }),
        cancelLabel: m.common_actions_not_now(),
        onConfirm: () =>
          void settleOrToast(
            () => zero.mutate(mutators.calls.cancel({ callId })),
            m.calls_cancel_failed({ noun: "call" }),
          ),
      }),
    onAnswerMove,
    onOpenMovedConversation: ({ postId }) => router.push(`/conversation/${postId}`),
  };

  return callbacks;
};
