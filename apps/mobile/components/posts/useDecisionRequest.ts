import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { buildDocFromText, trimJsonContent } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import * as Sentry from "@sentry/react-native";
import { useFeatureFlagResult } from "posthog-react-native";
import { useOptionalPost } from "@/components/posts/postContext";
import { captureMobileEvent } from "@/lib/analytics";
import { dev } from "@/lib/constants";
import { observeMutation } from "@/lib/optimisticMutation";
import { posthog } from "@/lib/posthog";
import { showToast } from "@/lib/toast";

export type DecisionRequestSource =
  | "resolve_dialog"
  | "update_dialog"
  | "retry"
  | "nudge"
  | "reply_menu";

export interface DecisionRequestOptions {
  note: string;
  source: DecisionRequestSource;
  mode: "resolve" | "update" | "retry" | "reply_and_resolve";
  anchorReplyId?: string;
}

const notifyDecisionFailure = () =>
  showToast({
    title: m.circles_decision_failed(),
    detail: m.common_feedback_please_try_again(),
    kind: "error",
  });

export const reportDecisionFailure = (error: unknown) => {
  Sentry.captureException(error);
  notifyDecisionFailure();
};

export const useDecisionsEnabled = () => {
  const flag = useFeatureFlagResult("decisions", posthog);
  return dev || (flag?.variant ?? flag?.enabled) === true;
};

export const useDecisionRequest = () => {
  const post = useOptionalPost();
  const z = useZero();

  return ({ note, source, mode, anchorReplyId }: DecisionRequestOptions) => {
    if (post === undefined) return Promise.resolve(false);
    const trimmed = note.trim();
    const resolutionNote = trimmed ? trimJsonContent(buildDocFromText(trimmed)) : null;
    const outcome = observeMutation(() =>
      z.mutate(
        mutators.decision.decide({
          postId: post.id,
          decisionRunId: createId(),
          resultDecisionId: createId(),
          anchorReplyId: anchorReplyId ?? null,
          resolutionNote,
        }),
      ),
    );

    void outcome.applied.then((applied) => {
      if (!applied) return;
      captureMobileEvent("decision_request_submitted", {
        post_id: post.id,
        target_circle_id: post.teamId,
        source,
        mode,
        has_resolution_note: resolutionNote !== null,
        is_update: !!post.currentDecision,
      });
    });

    return outcome.confirmed.then((confirmed) => {
      if (!confirmed) notifyDecisionFailure();
      return confirmed;
    });
  };
};
