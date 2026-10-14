<script lang="ts">
  import type { ActivityEntry } from "./types";
  import { useActivityViewing } from "./activityViewing.svelte";

  interface Props {
    entry: ActivityEntry;
  }

  const { entry }: Props = $props();

  useActivityViewing(() => ({ kind: "dm", partnerId: entry.subjectId }));
</script>
