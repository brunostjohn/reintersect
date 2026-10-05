<script lang="ts">
  import type { ChainPartProps } from "./types";
  import { Array, Predicate } from "effect";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import {
    useChainItemDetail,
    useChainItemDetailPrefetch,
  } from "$lib/components/agents/parts/itemDetail";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { multiChoiceAnswerLine, multiChoiceReplyLine } from "./multiChoiceAnswer";

  interface Props extends ChainPartProps<"tool-multiChoice"> {
    partIndex: number;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);
  const intent = usePrefetchIntent();

  const expandable = $derived(part.state === "output-available");
  const wantOpen = $derived(disclosure.intent ?? false);
  const presence = createCollapsiblePresence(() => wantOpen);
  const itemDetail = useChainItemDetail(() => ({
    partIndex,
    enabled: expandable && (wantOpen || presence.present),
  }));
  const answered = $derived((itemDetail.part as typeof part | undefined) ?? part);
  const open = $derived(
    wantOpen && (itemDetail.status === "idle" || itemDetail.status === "ready"),
  );
  const failureShown = $derived(wantOpen && itemDetail.status === "error");

  useChainItemDetailPrefetch(() => ({ partIndex, active: expandable && intent.active }));
</script>

<ChainStep
  isLast={isLast && !failureShown}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && itemDetail.status === "loading"}
  {expandable}
  triggerAttachment={intent.attach}
>
  <ChainPartActivity {part} {shimmer} />

  {#snippet detail()}
    {#if answered.state === "output-available"}
      <div class="flex flex-col gap-3">
        {#each answered.output?.answers ?? [] as answer, index (index)}
          {@const question = answered.input?.questions?.find(
            (asked) => asked?.title !== undefined && asked.title === answer?.question,
          )}
          <div class="flex flex-col gap-1">
            <p class="text-muted-foreground text-sm">{answer?.question}</p>
            <div class="border-muted-foreground/30 text-foreground border-l-2 pl-3 text-sm">
              {#if answer?.selected === "replies"}
                {@const replies = Array.filter(answer.replies ?? [], Predicate.isNotUndefined)}
                <ul class="marker:text-muted-foreground/50 list-disc space-y-0.5 pl-4">
                  {#each replies as reply, replyIndex (replyIndex)}
                    <li>{multiChoiceReplyLine(question, reply)}</li>
                  {/each}
                </ul>
              {:else}
                <p>{multiChoiceAnswerLine(question, answer)}</p>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {/snippet}
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={itemDetail.retry} />
