import type { MutatorResult } from "@reintersect/database/zero";
import type {
  CustomStatusArgsSchema,
  PresenceOverrideArgsSchema,
} from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const reportStatusMutation = (mutate: () => MutatorResult) =>
  void observeMutation(mutate).confirmed.then((ok) => {
    if (!ok) showToast({ kind: "error", title: m.member_status_update_failed() });
  });

export const useStatusMutations = () => {
  const z = useZero();

  return {
    setPresenceOverride: (args: typeof PresenceOverrideArgsSchema.Type) =>
      reportStatusMutation(() => z.mutate(mutators.member.setPresenceOverride(args))),
    setCustomStatus: (args: typeof CustomStatusArgsSchema.Type) =>
      reportStatusMutation(() => z.mutate(mutators.member.setCustomStatus(args))),
    clearCustomStatus: () =>
      reportStatusMutation(() => z.mutate(mutators.member.clearCustomStatus({}))),
  };
};
