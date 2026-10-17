import type { MutatorResult } from "@reintersect/database/zero";
import type { CorrectionCall, CorrectionPlan } from "./correctionPlans";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Match } from "effect";
import { useMemo } from "react";
import { observeMutation } from "@/lib/optimisticMutation";
import { dismissToast, showToast } from "@/lib/toast";
import {
  mergePlan,
  moveToNewPlan,
  moveToPlan,
  renamePlan,
  splitPlan,
  startConversationPlan,
  statusPlan,
  unfilePlan,
} from "./correctionPlans";

const UNDO_TOAST_MS = 8000;

type PlanOptions<Options> = Omit<Options, "teamId" | "nextId">;

type PlanInput<Builder> = Builder extends (options: infer Options) => unknown
  ? PlanOptions<Options>
  : never;

interface ReportOptions {
  readonly call: CorrectionCall;
  readonly failure: string;
  readonly onFailure?: () => void;
}

type Zero = ReturnType<typeof useZero>;

const mutate = (zero: Zero, call: CorrectionCall): MutatorResult =>
  Match.value(call).pipe(
    Match.discriminatorsExhaustive("kind")({
      move: ({ args }) => zero.mutate(mutators.circleChat.moveMessages(args)),
      start: ({ args }) => zero.mutate(mutators.circleChat.startConversation(args)),
      split: ({ args }) => zero.mutate(mutators.circleChat.splitConversation(args)),
      merge: ({ args }) => zero.mutate(mutators.circleChat.mergeConversations(args)),
      unmerge: ({ args }) => zero.mutate(mutators.circleChat.unmergeConversation(args)),
      rename: ({ args }) => zero.mutate(mutators.circleChat.renameConversation(args)),
      status: ({ args }) => zero.mutate(mutators.circleChat.setStatus(args)),
    }),
  );

const correctionRunner = (zero: Zero, teamId: string) => {
  const report = ({ call, failure, onFailure }: ReportOptions) =>
    void observeMutation(() => mutate(zero, call)).confirmed.then((confirmed) => {
      if (confirmed) return;

      onFailure?.();
      showToast({ kind: "error", title: failure });
    });

  const run = ({ correctionId, call, failure, undo }: CorrectionPlan) => {
    report({ call, failure, onFailure: () => dismissToast(correctionId) });

    if (undo === null) return;

    showToast({
      kind: "success",
      title: undo.message,
      key: correctionId,
      durationMs: UNDO_TOAST_MS,
      action: {
        label: m.common_actions_undo(),
        onPress: () =>
          report({ call: undo.call(createId()), failure: m.circle_chat_machine_undo_failed() }),
      },
    });
  };

  const scope = { teamId, nextId: createId };

  return {
    moveTo: (options: PlanInput<typeof moveToPlan>) => run(moveToPlan({ ...scope, ...options })),
    unfile: (options: PlanInput<typeof unfilePlan>) => run(unfilePlan({ ...scope, ...options })),
    startConversation: (messageId: string) => run(startConversationPlan({ ...scope, messageId })),
    moveToNew: (options: PlanInput<typeof moveToNewPlan>) =>
      run(moveToNewPlan({ ...scope, ...options })),
    split: (options: PlanInput<typeof splitPlan>) => run(splitPlan({ ...scope, ...options })),
    merge: (options: PlanInput<typeof mergePlan>) => run(mergePlan({ ...scope, ...options })),
    rename: (options: PlanInput<typeof renamePlan>) => run(renamePlan({ ...scope, ...options })),
    setStatus: (options: PlanInput<typeof statusPlan>) => run(statusPlan({ ...scope, ...options })),
  };
};

export type CorrectionRunner = ReturnType<typeof correctionRunner>;

export const useCorrectionRunner = (teamId: string): CorrectionRunner => {
  const zero = useZero();

  return useMemo(() => correctionRunner(zero, teamId), [zero, teamId]);
};
