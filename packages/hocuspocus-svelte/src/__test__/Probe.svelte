<script lang="ts">
  import type { RoomProbe, TestPresence } from "./types.ts";
  import {
    useAwareness,
    useConnectionStatus,
    useHocuspocusProvider,
    useSyncStatus,
  } from "#accessors.svelte.ts";

  interface Props {
    onProbe: (probe: RoomProbe) => void;
  }

  const { onProbe }: Props = $props();

  const probe = {
    awareness: useAwareness<TestPresence>(),
    connection: useConnectionStatus(),
    provider: useHocuspocusProvider(),
    sync: useSyncStatus(),
  };

  // svelte-ignore state_referenced_locally
  onProbe(probe);
</script>
