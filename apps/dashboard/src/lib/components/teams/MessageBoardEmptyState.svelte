<script lang="ts">
  import { onMount } from "svelte";
  import { analytics } from "$lib/analytics";

  onMount(() => {
    analytics.capture("empty_state_shown", { kind: "message_board" });
  });
</script>

<div class="rounded-md p-4">
  <p class="text-center text-muted-foreground">
    No conversations yet. Why not start the first one?
  </p>
</div>
