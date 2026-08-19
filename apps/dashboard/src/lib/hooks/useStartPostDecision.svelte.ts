import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface StartPostDecisionOptions {
  postId: string;
  anchorReplyId: string | null;
}

const settleMutation = async <A>(promise: Promise<A>) => {
  try {
    return await promise;
  } catch (error) {
    return { type: "error" as const, error };
  }
};

export const useStartPostDecision = () => {
  const z = useZero();

  return async (options: StartPostDecisionOptions) => {
    const { client, server } = z.mutate(
      mutators.decision.decide({
        postId: options.postId,
        decisionRunId: createId(),
        anchorReplyId: options.anchorReplyId,
      }),
    );
    const serverResult = settleMutation(server);
    const optimistic = await settleMutation(client);

    if (optimistic.type === "error") {
      void serverResult;
      standardErrorHandler("Failed to start the decision", optimistic.error);
      return false;
    }

    void serverResult.then((result) => {
      if (result.type === "error") {
        standardErrorHandler("Failed to start the decision", result.error);
      }
    });

    return true;
  };
};
