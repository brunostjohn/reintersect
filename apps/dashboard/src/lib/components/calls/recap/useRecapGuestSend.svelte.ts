import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { Array, Effect } from "effect";
import { watch } from "runed";
import { toast } from "svelte-sonner";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import { useZeroQuery } from "$lib/components/zero";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";
import { recapGuests, recapSends } from "./recapGuests";

const SEND_PARAM = "send";

export const useRecapGuestSend = (callId: () => string) => {
  const callQuery = useZeroQuery(() => queries.calls.byId({ callId: callId() }));
  const orgQuery = useZeroQuery(() => queries.orgs.current());

  let open = $state(false);
  let pending = $state(false);

  const record = $derived(callQuery.current);
  const guests = $derived(
    record ? recapGuests({ participants: record.participants, invites: record.invites }) : [],
  );
  const sends = $derived(recapSends(guests));
  const shown = $derived(
    record?.processingStatus === "ready" &&
      record.summary !== null &&
      record.recapDeletedAt === null &&
      guests.length > 0 &&
      (orgQuery.current?.callRecapEmailsToGuests === false || sends.length > 0),
  );

  watch(
    () => [shown, page.url.searchParams.get(SEND_PARAM)] as const,
    ([visible, requested]) => {
      if (!visible || requested !== "guests") return;

      const url = new URL(location.href);

      url.searchParams.delete(SEND_PARAM);
      replaceState(url, page.state);
      open = true;
    },
  );

  const send = async (inviteIds: readonly string[]) => {
    if (!Array.isNonEmptyReadonlyArray(inviteIds)) return;

    pending = true;

    try {
      await ReintersectClientRuntime.runPromise(
        Effect.flatMap(APIClient, (client) =>
          client.Calls.sendCallRecapToGuests({
            path: { callId: callId() },
            payload: { inviteIds },
          }),
        ),
      );
      open = false;
      toast.success(m.calls_recap_send_done({ count: inviteIds.length }));
    } catch {
      toast.error(m.calls_recap_send_failed());
    } finally {
      pending = false;
    }
  };

  return {
    get shown() {
      return shown;
    },
    get guests() {
      return guests;
    },
    get sends() {
      return sends;
    },
    get pending() {
      return pending;
    },
    get open() {
      return open;
    },
    set open(next: boolean) {
      open = next;
    },
    send,
  };
};
