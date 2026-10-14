<script lang="ts">
  import { formatMessagePermalinkHash } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { StatusChip } from "$lib/components/circleChat/primitives";
  import { useZeroQuery } from "$lib/components/zero";
  import { dmWaitingStatus, waitingEvidenceId } from "./waitingChip";

  interface Props {
    partnerId: string;
  }

  const { partnerId }: Props = $props();

  const auth = useAuthContext();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));
  const stateQuery = useZeroQuery(() => queries.dmExtras.pairState({ personId: partnerId }));
  const pairState = $derived(stateQuery.stale ? undefined : stateQuery.current);
  const evidenceId = $derived(waitingEvidenceId(pairState));
  const evidenceQuery = useZeroQuery(() =>
    evidenceId === undefined
      ? undefined
      : queries.people.oneSingularMessage({ id: evidenceId, personId: partnerId }),
  );

  const status = $derived(
    dmWaitingStatus({
      state: pairState,
      partner: personQuery.current,
      evidence: evidenceQuery.current,
      viewerId: auth.memberId,
      partnerId,
    }),
  );

  const jump = (messageId: string) =>
    void goto(formatMessagePermalinkHash(messageId), { noScroll: true, keepFocus: true });
</script>

{#if status}
  <StatusChip {status} size="line" onjump={jump} />
{/if}
