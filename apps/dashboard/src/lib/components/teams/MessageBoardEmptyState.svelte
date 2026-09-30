<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { analytics } from "$lib/analytics";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";

  const startup = useAppStartup();

  $effect(() => {
    if (startup?.pending) return;
    analytics.capture("empty_state_shown", { kind: "message_board" });
  });
</script>

<div class="rounded-md p-4">
  <p class="text-center text-muted-foreground">
    {m.circles_board_empty()}
  </p>
</div>
