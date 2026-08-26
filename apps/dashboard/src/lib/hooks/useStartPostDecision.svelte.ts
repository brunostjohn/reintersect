import type { DecisionResolution } from "$lib/components/teams/postView/types";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

type StartPostDecisionOptions = DecisionResolution & {
  postId: string;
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
          standardErrorHandler("Failed to start the decision", result.error);
        }
      });
    const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

    if (optimistic.type === "error") {
      standardErrorHandler("Failed to start the decision", optimistic.error);
      return false;
    }

    return true;
  };
};
