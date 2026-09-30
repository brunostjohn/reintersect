<script lang="ts">
  import type { CallRecord } from "./callRecord";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import CallActionButton from "./CallActionButton.svelte";
  import { useCallIntent } from "./callIntent.svelte";
  import { providePostCallsState } from "./postCallsState.svelte";

  interface Props {
    calls?: readonly CallRecord[];
    variant?: "default" | "floating";
  }

  const { calls = [], variant = "default" }: Props = $props();

  setCallsStoryZero({ calls: () => calls });
  providePostCallsState(() => ({
    postId: "post-1",
    teamId: "team-1",
    teamSlug: "product",
    onSchedule: () => undefined,
  }));

  const intent = useCallIntent(() => ({
    postId: "post-1",
    teamId: "team-1",
    teamSlug: "product",
    source: variant === "floating" ? "floating_header" : "actions_bar",
  }));
</script>

<div class="flex items-center gap-2">
  <CallActionButton {intent} {variant} />
</div>
