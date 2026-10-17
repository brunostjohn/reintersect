<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { useCircleConnection } from "./circleConnection.svelte";

  interface Props {
    teamId: string;
    class?: string;
  }

  const { teamId, class: className }: Props = $props();

  const connection = useCircleConnection(() => teamId);
</script>

{#if connection.identity?.live}
  <p class={cn("text-xs text-muted-foreground", className)}>
    {m.connect_composer_agent_memory_note()}
  </p>
{/if}
