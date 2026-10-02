<script lang="ts">
  import type { ChainPartProps } from "./types";
  import { m } from "@reintersect/copy/messages";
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

  interface Answer {
    question: string;
    selected: "reply" | "userTyped" | "skipped";
    reply?: string;
    answer?: string;
  }

  const answers = $derived(
    answered.state === "output-available" ? (answered.output.answers ?? []) : [],
  );

  const answerLine = (answer: Answer) => {
    if (answer.selected === "skipped") return m.common_status_skipped();
    if (answer.selected === "userTyped") return answer.answer ?? "";

    const question =
      answered.state === "output-available"
        ? answered.input.questions.find(({ title }) => title === answer.question)
        : undefined;
    const isRecommended = question?.replies.some(
      ({ reply, recommended }) => reply === answer.reply && recommended === true,
    );

    return isRecommended
      ? m.agents_activity_questions_answer_recommended({ reply: answer.reply ?? "" })
      : (answer.reply ?? "");
  };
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
    <div class="flex flex-col gap-3">
      {#each answers as answer, index (index)}
        <div class="flex flex-col gap-1">
          <p class="text-muted-foreground text-sm">{answer.question}</p>
          <p class="border-muted-foreground/30 text-foreground border-l-2 pl-3 text-sm">
            {answerLine(answer)}
          </p>
        </div>
      {/each}
    </div>
  {/snippet}
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={itemDetail.retry} />
