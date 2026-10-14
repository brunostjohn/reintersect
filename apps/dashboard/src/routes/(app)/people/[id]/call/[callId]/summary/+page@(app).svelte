<script lang="ts">
  import type { PageProps } from "./$types";
  import DmRecap from "$lib/components/calls/dm/DmRecap.svelte";

  const { data }: PageProps = $props();
</script>

{#key data.callId}
  <DmRecap
    partnerMemberId={data.partnerMemberId}
    callId={data.callId}
    initialPane={data.initialPane}
    focusSeq={data.focusSeq}
    focusMessageId={data.focusMessageId}
    focusItem={data.focusItem}
    pinnedTranscriptVersion={data.pinnedTranscriptVersion}
    summaryView={data.summaryView}
  />
{/key}
