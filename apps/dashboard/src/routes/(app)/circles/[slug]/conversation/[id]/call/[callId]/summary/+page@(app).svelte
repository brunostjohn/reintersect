<script lang="ts">
  import type { PageProps } from "./$types";
  import MemberRecap from "$lib/components/calls/recap/MemberRecap.svelte";

  const { data }: PageProps = $props();
</script>

{#key data.callId}
  <MemberRecap
    teamSlug={data.teamSlug}
    postId={data.postId}
    callId={data.callId}
    source={data.source}
    initialPane={data.initialPane}
    focusSeq={data.focusSeq}
    focusMessageId={data.focusMessageId}
    focusItem={data.focusItem}
    pinnedTranscriptVersion={data.pinnedTranscriptVersion}
    summaryView={data.summaryView}
  />
{/key}
