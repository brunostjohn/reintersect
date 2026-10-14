import type { CallRecord } from "$lib/components/calls/callRecord";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { useZeroQuery } from "$lib/components/zero";
import { APIClient, eq } from "$lib/effect";
import { hasCurrentRole } from "$lib/hooks/rolePermissions";

type DeletableCall = Pick<
  CallRecord,
  "id" | "status" | "createdById" | "recapDeletedAt" | "recapDeletedById"
>;

interface RecapDeleteInputs {
  readonly teamSlug: string | null;
  readonly memberId: string | undefined;
  readonly call: DeletableCall | null;
}

export const useRecapDelete = (inputs: () => RecapDeleteInputs) => {
  const circleMemberQuery = useZeroQuery(() => {
    const { teamSlug } = inputs();

    return teamSlug === null ? undefined : queries.circles.meMember({ teamSlug });
  });
  const deleterQuery = useZeroQuery(() => {
    const memberId = inputs().call?.recapDeletedById;

    return memberId ? queries.people.person({ memberId }) : undefined;
  });

  let open = $state(false);

  const removal = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["call-recap", "delete", inputs().call?.id],
      mutationFn: Effect.fnUntraced(function* (callId: string) {
        const client = yield* APIClient;

        return yield* client.Calls.deleteCallRecap({ path: { callId } });
      }),
      onSuccess: () => {
        open = false;
      },
      onError: () => {
        toast.error(m.calls_recap_delete_failed());
      },
    }),
  );

  const canDelete = $derived.by(() => {
    const { call, memberId } = inputs();

    if (call === null || call.status !== "ended" || call.recapDeletedAt !== null) return false;

    return (
      call.createdById === memberId ||
      inputs().teamSlug === null ||
      hasCurrentRole(circleMemberQuery.current?.role, ["owner", "admin"])
    );
  });
  const deletedBy = $derived(
    deleterQuery.current ? userDisplayName(deleterQuery.current.user) : null,
  );

  return {
    get canDelete() {
      return canDelete;
    },
    get deletedBy() {
      return deletedBy;
    },
    get open() {
      return open;
    },
    set open(next: boolean) {
      open = next || removal.isPending;
    },
    get pending() {
      return removal.isPending;
    },
    confirm: () => {
      const callId = inputs().call?.id;

      if (callId !== undefined && !removal.isPending) removal.mutate(callId);
    },
  };
};
