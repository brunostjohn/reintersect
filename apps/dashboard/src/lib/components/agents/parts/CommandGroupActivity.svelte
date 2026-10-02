<script lang="ts">
  import type { GroupedCodingPart } from "./chainGroups";
  import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
  import {
    nestedDisclosureKey,
    partDisclosureKey,
    useDisclosure,
  } from "$lib/components/agents/disclosure";
  import ChainStep from "./ChainStep.svelte";
  import CommandActivity from "./CommandActivity.svelte";
  import CountedLine from "./CountedLine.svelte";
  import { commandGroupLabelParts } from "./chainGroups";

  interface Props {
    parts: ReadonlyArray<GroupedCodingPart>;
    isLast: boolean;
    shimmer: boolean;
    conversationId?: string;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, conversationId, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const labelParts = $derived(commandGroupLabelParts(parts));

  const open = $derived(disclosure.intent ?? false);
</script>

{#snippet detail()}
  <div class="pt-1">
    {#each parts as entry, index (entry.partIndex)}
      <CommandActivity
        part={entry.codingPart}
        partIndex={entry.partIndex}
        isLast={index === parts.length - 1}
        shimmer={false}
        {conversationId}
        disclosureKey={nestedDisclosureKey(disclosureKey, partDisclosureKey(entry))}
      />
    {/each}
  </div>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={disclosure.set}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <SquareTerminalIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline leading-5">
    <CountedLine {...labelParts} {shimmer} />
  </span>
</ChainStep>
