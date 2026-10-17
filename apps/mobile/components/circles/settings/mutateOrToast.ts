import type { MutatorResult } from "@reintersect/database/zero";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export const mutateOrToast = (mutate: () => MutatorResult, failureTitle: string) => {
  void observeMutation(mutate).confirmed.then((confirmed) => {
    if (!confirmed) showToast({ kind: "error", title: failureTitle });
  });
};
