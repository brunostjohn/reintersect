<script lang="ts">
  import type { ActivityEntry, ActivityMode } from "./types";
  import ActivityDetail from "./ActivityDetail.svelte";

  interface Props {
    initialEntry: ActivityEntry;
    mode: ActivityMode;
  }

  const { initialEntry, mode }: Props = $props();

  // svelte-ignore state_referenced_locally
  let entry = $state(initialEntry);

  const ignore = () => undefined;

  export const select = (next: ActivityEntry) => {
    entry = next;
  };
</script>

<ActivityDetail
  {entry}
  {mode}
  wide
  opened={false}
  entryModality="keyboard"
  focusRequest={0}
  onmarkunread={ignore}
  ondelete={ignore}
  onpromisedone={ignore}
  onpromisedrop={ignore}
  onsnooze={ignore}
  onback={ignore}
  onescape={ignore}
/>
