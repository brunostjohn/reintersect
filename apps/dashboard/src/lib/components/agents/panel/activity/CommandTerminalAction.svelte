<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useAttachableCommand } from "$lib/components/agents/activity/attachableCommand.svelte";

  interface Props {
    task: ConversationTask;
    name: string;
    onAttach: () => void;
  }

  const { task, name, onAttach }: Props = $props();

  const attachable = useAttachableCommand(() => task);
</script>

{#if attachable.current}
  <Button
    variant="outline"
    size="sm"
    class="h-7 shrink-0 gap-1.5 px-2.5 text-xs max-md:h-9"
    aria-label={m.agents_panel_activity_open_terminal({ name })}
    data-activity-attach-terminal
    onclick={onAttach}
  >
    <SquareTerminalIcon class="size-3.5" />
    {m.agents_activity_task_attach_terminal()}
  </Button>
{/if}
