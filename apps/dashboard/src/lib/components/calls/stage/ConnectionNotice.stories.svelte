<script module lang="ts">
  import type { CallDisconnectReason, CallPhase } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import AudioUnblockNotice from "./AudioUnblockNotice.svelte";
  import ConnectionNotice from "./ConnectionNotice.svelte";

  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Connection notice",
    component: ConnectionNotice,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet notice(phase: CallPhase, reason: CallDisconnectReason | null = null)}
  <CallStoryFrame class="flex h-40 items-start justify-center p-6">
    <ConnectionNotice {phase} {reason} onRejoin={noop} onLeave={noop} />
  </CallStoryFrame>
{/snippet}

<Story asChild name="Reconnecting">{@render notice("reconnecting")}</Story>

<Story asChild name="Disconnected">{@render notice("disconnected", "connection_lost")}</Story>

<Story asChild name="Removed">{@render notice("disconnected", "removed")}</Story>

<Story asChild name="Ended">{@render notice("ended")}</Story>

<Story asChild name="Joined elsewhere">
  {@render notice("disconnected", "duplicate_identity")}
</Story>

<Story asChild name="Beside audio unblock">
  <CallStoryFrame class="flex h-48 flex-col items-center gap-2 p-6">
    <ConnectionNotice
      phase="disconnected"
      reason="connection_lost"
      onRejoin={noop}
      onLeave={noop}
    />
    <AudioUnblockNotice onStartAudio={noop} />
    <ConnectionNotice phase="disconnected" reason="removed" onRejoin={noop} onLeave={noop} />
  </CallStoryFrame>
</Story>
