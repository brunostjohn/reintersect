import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface RemovePostDecisionOptions {
  postId: string;
  expectedDecisionId: string | null;
  expectedDecisionRunId: string | null;
}

export const useRemovePostDecision = () => {
  const z = useZero();

  return async (options: RemovePostDecisionOptions) => {
    const { client, server } = z.mutate(
      mutators.decision.remove({
        postId: options.postId,
        expectedDecisionId: options.expectedDecisionId,
        expectedDecisionRunId: options.expectedDecisionRunId,
      }),
    );
    void server
      .catch((error: unknown) => ({ type: "error" as const, error }))
      .then((result) => {
        if (result.type === "error") {
          standardErrorHandler(m.errors_decision_remove_failed(), result.error);
        }
      });
    const optimistic = await client.catch((error: unknown) => ({
      type: "error" as const,
      error,
    }));

    if (optimistic.type === "error") {
      standardErrorHandler(m.errors_decision_remove_failed(), optimistic.error);
      return false;
    }

    return true;
  };
};
