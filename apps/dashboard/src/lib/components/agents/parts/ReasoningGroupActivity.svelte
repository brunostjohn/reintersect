<script lang="ts">
  import type { ReasoningGroupItem } from "./reasoningGroups";
  import BrainIcon from "@lucide/svelte/icons/brain";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ChainStep from "./ChainStep.svelte";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { ChainItemDetailSource, useChainItemDetails } from "./itemDetail";
  import { getReasoningFlags } from "./reasoningActivity";
  import {
    reasoningGroupExpandable,
    reasoningGroupLines,
    reasoningGroupTitle,
    resolveReasoningPart,
  } from "./reasoningGroups";
  import StepDetailFailure from "./StepDetailFailure.svelte";

  interface Props {
    parts: ReasoningGroupItem["parts"];
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);
  const intent = usePrefetchIntent();
  const details = useChainItemDetails();

  const memberDetail = $derived(parts.map(({ part }) => getReasoningFlags(part).hasDetail));
  const title = $derived(reasoningGroupTitle(parts));
  const expandable = $derived(reasoningGroupExpandable(parts));
  const wantOpen = $derived(disclosure.intent ?? false);
  const statuses = $derived(parts.map(({ partIndex }) => details.detail(partIndex)?.status));
  const blocked = $derived(statuses.some((status) => status === "loading" || status === "error"));
  const open = $derived(wantOpen && !blocked);
  const failureShown = $derived(wantOpen && statuses.includes("error"));

  const retryFailed = () => {
    for (const { partIndex } of parts) {
      const detail = details.detail(partIndex);

      if (detail?.status === "error") detail.retry();
    }
  };

  const presence = createCollapsiblePresence(() => open);
  const fetching = $derived(wantOpen || presence.present);
  const lines = $derived(
    reasoningGroupLines(
      parts.map((member) => ({
        ...member,
        part: resolveReasoningPart(member.part, details.detail(member.partIndex)?.part),
      })),
    ),
  );
</script>

{#each parts as member, index (member.partIndex)}
  <ChainItemDetailSource
    {details}
    partIndex={member.partIndex}
    enabled={fetching && memberDetail[index]}
    prefetch={intent.active && memberDetail[index]}
  />
{/each}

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
  isLast={isLast && !failureShown}
  {expandable}
  {detail}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && statuses.includes("loading")}
  triggerAttachment={intent.attach}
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
<StepDetailFailure failed={failureShown} {isLast} onRetry={retryFailed} />
