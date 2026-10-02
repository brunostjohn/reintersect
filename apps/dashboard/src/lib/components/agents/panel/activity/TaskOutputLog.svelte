<script lang="ts">
  import type {
    ActivityTransports,
    TaskChunkStream,
    TaskOutputChunk,
    TaskOutputTarget,
  } from "./types.ts";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { onDestroy } from "svelte";
  import TerminalOutput from "$lib/components/agents/parts/TerminalOutput.svelte";
  import { outputStreamKey } from "./activityRows";
  import { TaskChunkFeed } from "./taskChunkFeed.svelte";

  interface Props {
    id: string;
    target: TaskOutputTarget;
    live: boolean;
    transports: ActivityTransports;
  }

  const { id, target, live, transports }: Props = $props();

  const feed = new TaskChunkFeed<TaskOutputChunk>({
    stream: (): TaskChunkStream<TaskOutputChunk> => ({
      key: outputStreamKey(target),
      transport: transports.output(target),
    }),
    live: () => live,
  });

  onDestroy(() => feed.dispose());
</script>

<div {id} class="pt-1.5 pb-1" data-task-output>
  {#if feed.missing}
    <p class="text-muted-foreground px-1 text-xs" data-task-output-missing>
      {m.agents_panel_activity_output_missing()}
    </p>
  {:else if feed.failed}
    <div class="flex items-center gap-2 px-1" role="alert" data-task-output-failed>
      <p class="text-muted-foreground text-xs">{m.agents_command_terminal_output_failed()}</p>
      <Button
        variant="ghost"
        size="sm"
        class="text-muted-foreground hover:text-foreground h-6 gap-1 px-1.5 text-xs"
        onclick={() => feed.retry()}
      >
        <RotateCw class="size-3" />
        {m.common_actions_retry()}
      </Button>
    </div>
  {:else if feed.chunks.length > 0}
    <div class="overflow-hidden rounded-lg border border-white/10 bg-zinc-900 text-zinc-100">
      <TerminalOutput chunks={feed.chunks} />
    </div>
  {:else if feed.loaded}
    <p class="text-muted-foreground px-1 text-xs" data-task-output-empty>
      {m.agents_panel_activity_output_empty()}
    </p>
  {/if}
</div>
