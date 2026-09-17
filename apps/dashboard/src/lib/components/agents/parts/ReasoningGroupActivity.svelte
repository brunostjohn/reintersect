<script lang="ts">
  import type { ReasoningGroupItem } from "./reasoningGroups";
  import BrainIcon from "@lucide/svelte/icons/brain";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import ChainStep from "./ChainStep.svelte";
  import { reasoningGroupLines, reasoningGroupTitle } from "./reasoningGroups";

  interface Props {
    parts: ReasoningGroupItem["parts"];
    isLast: boolean;
    shimmer: boolean;
  }

  const { parts, isLast, shimmer }: Props = $props();

  const title = $derived(reasoningGroupTitle(parts));
  const lines = $derived(reasoningGroupLines(parts));

  let open = $state(false);
</script>

{#snippet detail()}
  <ul class="marker:text-muted-foreground/50 list-disc space-y-1 py-1 pl-4">
    {#each lines as line (line.key)}
      <li class="text-muted-foreground min-w-0 break-words pl-1 text-[13px] leading-5">
        {line.text}
      </li>
    {/each}
  </ul>
{/snippet}

<ChainStep
  {isLast}
  expandable={lines.length > 0}
  {detail}
  {open}
  onOpenChange={(next) => (open = next)}
>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <BrainIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline leading-5">
    <PopInLine text={title.text} changeKey={title.changeKey} {shimmer} class="text-sm leading-5" />
  </span>
</ChainStep>
