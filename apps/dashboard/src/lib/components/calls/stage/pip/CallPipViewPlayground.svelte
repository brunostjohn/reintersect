<script lang="ts">
  import type { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import CallPipView from "./CallPipView.svelte";

  interface Props {
    room: FakeCallRoom;
    width?: number;
    height?: number;
  }

  const { room, width = 360, height = 300 }: Props = $props();

  const noop = () => undefined;
</script>

<CallStoryFrame class="flex min-h-dvh items-start justify-center bg-muted/40 p-8">
  <div
    class="overflow-hidden rounded-xl border border-border shadow-lg"
    style:width="{width}px"
    style:height="{height}px"
  >
    <CallPipView {room} noun="meeting" onLeave={noop} />
  </div>
</CallStoryFrame>
