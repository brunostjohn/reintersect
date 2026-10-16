import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { useZeroMutation } from "$lib/components/zero";
import { AppInvocationsRPCClient, eq } from "$lib/effect";
import { rerunAppCommand } from "./commandRerun";

export const useAppInvocationActions = () => {
  const dismissal = useZeroMutation(() => ({
    mutator: mutators.appInvocation.dismiss,
    errorMessage: m.app_invocations_dismiss_failed(),
  }));
  const sharing = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["app-invocation", "share"],
      mutationFn: Effect.fnUntraced(function* (invocationId: string) {
        const client = yield* AppInvocationsRPCClient;

        return yield* client.ShareAppInvocation({ invocationId });
      }),
      onError: () => {
        toast.error(m.app_invocations_share_failed());
      },
    }),
  );

  return {
    share: (invocationId: string) => sharing.mutate(invocationId),
    isSharing: (invocationId: string) => sharing.isPending && sharing.variables === invocationId,
    dismiss: (invocationId: string) => void dismissal.mutate({ invocationId }),
    runAgain: rerunAppCommand,
  };
};
