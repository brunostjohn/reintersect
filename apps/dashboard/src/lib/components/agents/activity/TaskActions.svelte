<script lang="ts">
  import type { TaskAction, TaskActionKey } from "./types";
  import PanelRightOpenIcon from "@lucide/svelte/icons/panel-right-open";
  import ScrollTextIcon from "@lucide/svelte/icons/scroll-text";
  import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    actions: ReadonlyArray<TaskAction>;
    name: string;
  }

  const { actions, name }: Props = $props();

  const LABELS: Readonly<Record<TaskActionKey, () => string>> = {
    openSubagent: () => m.common_actions_open(),
    showOutput: () => m.agents_activity_task_show_output(),
    attachTerminal: () => m.agents_activity_task_attach_terminal(),
  };

  const ARIA_LABELS: Readonly<Partial<Record<TaskActionKey, (target: string) => string>>> = {
    openSubagent: (target) => m.agents_panel_activity_open_subagent({ name: target }),
  };
</script>

{#if actions.length > 0}
  <div data-task-actions class="flex flex-wrap items-center gap-2">
    {#each actions as action (action.key)}
      <Button
        variant="outline"
        size="sm"
        class="h-7 gap-1.5 px-2.5 text-xs max-md:h-9"
        aria-label={ARIA_LABELS[action.key]?.(name)}
        data-task-action={action.key}
        onclick={action.run}
      >
        {#if action.key === "openSubagent"}
          <PanelRightOpenIcon class="size-3.5" />
        {:else if action.key === "showOutput"}
          <ScrollTextIcon class="size-3.5" />
        {:else}
          <SquareTerminalIcon class="size-3.5" />
        {/if}
        {LABELS[action.key]()}
      </Button>
    {/each}
  </div>
{/if}
