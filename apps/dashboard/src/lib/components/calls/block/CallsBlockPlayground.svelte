<script lang="ts">
  import type { CallMirror } from "$lib/components/calls/callMirror";
  import type { CallRecord } from "$lib/components/calls/callRecord";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { providePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import CallsBlock from "./CallsBlock.svelte";
  import { provideCallSeams } from "./callSeams";
  import { revealCallsBlock } from "./revealCallsBlock";
  import { type CallsStoryQueryState, setCallsStoryZero } from "./storyCalls";

  interface Props {
    state?: CallsStoryQueryState;
    calls?: readonly CallRecord[];
    mirrors?: readonly CallMirror[];
    connection?: unknown;
    width?: number;
    postId?: string;
    revealCallId?: string;
    person?: unknown;
  }

  const {
    state = "ready",
    calls = [],
    mirrors = [],
    connection,
    width = 720,
    postId = "post-1",
    revealCallId,
    person,
  }: Props = $props();

  setIsPhoneContext();
  setCallsStoryZero({
    state: () => state,
    calls: () => calls,
    mirrors: () => mirrors,
    views: (queryName) => {
      if (queryName === "people.person") return person;
      if (queryName === "connect.forCircle") return connection;

      return undefined;
    },
  });
  providePostCallsState(() => ({ postId, teamId: "team-1", teamSlug: "product" }));
  provideCallSeams(() => ({
    onRetry: () => undefined,
    onEnd: () => undefined,
  }));

  onMount(() =>
    revealCallId === undefined ? undefined : revealCallsBlock({ postId, callId: revealCallId }),
  );
</script>

<div class="flex flex-col gap-6" style:max-width="{width}px">
  <CallsBlock {postId} teamId="team-1" teamSlug="product" />
  <p class="text-xs text-muted-foreground">The block renders nothing above this line when empty.</p>
</div>
