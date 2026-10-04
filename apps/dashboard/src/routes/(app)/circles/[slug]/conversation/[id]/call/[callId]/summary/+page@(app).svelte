<script lang="ts">
  import type { PageProps } from "./$types";
  import { queries } from "@reintersect/zero";
  import ConnectedRecap from "$lib/components/calls/recap/ConnectedRecap.svelte";
  import MemberRecap from "$lib/components/calls/recap/MemberRecap.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const { data }: PageProps = $props();

  const callQuery = useZeroQuery(() => queries.calls.byId({ callId: data.callId }));
  const mirrorQuery = useZeroQuery(() => queries.calls.mirrorById({ mirrorId: data.callId }));

  const mirror = $derived(
    mirrorQuery.current?.postId === data.postId ? mirrorQuery.current : undefined,
  );
  const native = $derived(
    callQuery.current !== undefined || (mirrorQuery.complete && mirror === undefined),
  );
</script>

{#if mirror}
  {#key data.callId}
    <ConnectedRecap
      teamSlug={data.teamSlug}
      postId={data.postId}
      {mirror}
      source={data.source}
      summaryView={data.summaryView}
    />
  {/key}
{:else if native}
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
{/if}
