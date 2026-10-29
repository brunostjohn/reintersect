<script lang="ts">
  import type { CollabHarnessProps } from "./types.ts";
  import HocuspocusRoom from "#HocuspocusRoom.svelte";
  import HocuspocusSocket from "#HocuspocusSocket.svelte";
  import EventProbe from "./EventProbe.svelte";
  import Probe from "./Probe.svelte";

  const { rooms, socket }: CollabHarnessProps = $props();
</script>

<HocuspocusSocket {...socket}>
  {#each rooms as room, index (index)}
    <HocuspocusRoom
      document={room.document}
      name={room.name}
      onStateless={room.onStateless}
      token={room.token}
    >
      <Probe onProbe={room.onProbe} />

      {#if room.onEvent}
        <EventProbe onEvent={(payload) => room.onEvent?.(payload)} />
      {/if}
    </HocuspocusRoom>
  {/each}
</HocuspocusSocket>
