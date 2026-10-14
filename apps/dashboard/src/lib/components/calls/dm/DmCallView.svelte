<script lang="ts">
  import type { CallEntryState } from "$lib/components/calls/callRecord";
  import type { DmCall, DmCallPartner } from "./types";
  import { resolve } from "$app/paths";
  import DmCallNoAnswer from "./DmCallNoAnswer.svelte";
  import DmCallRoom from "./DmCallRoom.svelte";
  import { useDmCallStart } from "./dmCallStart.svelte";

  interface Props {
    call: DmCall;
    partner: DmCallPartner;
    viewerMemberId: string | undefined;
    entry: CallEntryState | undefined;
  }

  const { call, partner, viewerMemberId, entry }: Props = $props();

  const dmStart = useDmCallStart();

  const unanswered = $derived(
    call.createdById === viewerMemberId &&
      (call.ringOutcome === "declined" || call.ringOutcome === "missed"),
  );
</script>

{#if unanswered}
  <DmCallNoAnswer
    {partner}
    chatHref={resolve(`/people/${partner.memberId}`)}
    calling={dmStart.pending}
    onCallAgain={() =>
      void dmStart.start({
        partnerMemberId: partner.memberId,
        openCallId: undefined,
        source: "dm_header",
      })}
  />
{:else}
  {#key call.id}
    <DmCallRoom {call} {partner} {viewerMemberId} {entry} />
  {/key}
{/if}
