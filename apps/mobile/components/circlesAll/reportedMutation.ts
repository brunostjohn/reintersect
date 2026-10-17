import type { MutatorResult } from "@reintersect/database/zero";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export const runReportedMutation = (mutate: () => MutatorResult, errorTitle: string) =>
  void observeMutation(mutate).confirmed.then((ok) => {
    if (!ok) showToast({ kind: "error", title: errorTitle });
  });
