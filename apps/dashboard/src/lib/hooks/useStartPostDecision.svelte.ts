import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface StartPostDecisionOptions {
  postId: string;
  anchorReplyId: string | null;
  resolutionNote?: JSONContent | null;
}

export const useStartPostDecision = () => {
  const z = useZero();

  return async (options: StartPostDecisionOptions) => {
    const { client, server } = z.mutate(
      mutators.decision.decide({
        postId: options.postId,
        decisionRunId: createId(),
        resultDecisionId: createId(),
        anchorReplyId: options.anchorReplyId,
        resolutionNote: options.resolutionNote ?? null,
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
