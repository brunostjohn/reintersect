import type { DecisionMode, DecisionSource } from "$lib/analytics/types";
import type { DecisionResolution } from "$lib/components/teams/postView/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

type StartPostDecisionOptions = DecisionResolution & {
  postId: string;
  teamId: string;
  source: DecisionSource;
  isUpdate: boolean;
};

const toDecisionMode = (options: StartPostDecisionOptions): DecisionMode => {
  if (options.mode === "reply_and_resolve") return "reply_and_resolve";
  if (options.source === "retry") return "retry";

  return options.isUpdate ? "update" : "resolve";
};

export const useStartPostDecision = () => {
  const z = useZero();

  return async (options: StartPostDecisionOptions) => {
    const resolution =
      options.mode === "resolve"
        ? { anchorReplyId: null, resolutionNote: options.resolutionNote ?? null }
        : { anchorReplyId: options.replyId, resolutionNote: null };
    const { client, server } = z.mutate(
      mutators.decision.decide({
        postId: options.postId,
        decisionRunId: createId(),
        resultDecisionId: createId(),
        ...resolution,
      }),
    );
    void server
      .catch((error) => ({ type: "error" as const, error }))
      .then((result) => {
        if (result.type === "error") {
          standardErrorHandler(m.errors_decision_start_failed(), result.error);
        }
      });
    const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

    if (optimistic.type === "error") {
      standardErrorHandler(m.errors_decision_start_failed(), optimistic.error);
      return false;
    }

    analytics.capture("decision_request_submitted", {
      post_id: options.postId,
      target_circle_id: options.teamId,
      source: options.source,
      mode: toDecisionMode(options),
      has_resolution_note: resolution.resolutionNote !== null,
      is_update: options.isUpdate,
    });

    return true;
  };
};
