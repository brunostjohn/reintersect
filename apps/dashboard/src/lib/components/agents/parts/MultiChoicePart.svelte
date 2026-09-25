<script lang="ts">
  import type { ChainPartProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";

  const { part, isLast, shimmer }: ChainPartProps<"tool-multiChoice"> = $props();

  let expanded = $state(false);

  interface Answer {
    question: string;
    selected: "reply" | "userTyped" | "skipped";
    reply?: string;
    answer?: string;
  }

  const answerLine = (answer: Answer) => {
    if (answer.selected === "skipped") return m.common_status_skipped();
    if (answer.selected === "userTyped") return answer.answer ?? "";

    const question =
      part.state === "output-available"
        ? part.input.questions.find(({ title }) => title === answer.question)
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
  {isLast}
  open={expanded}
  onOpenChange={(next) => (expanded = next)}
  expandable={part.state === "output-available"}
>
  <ChainPartActivity {part} {shimmer} />

  {#snippet detail()}
    {#if part.state === "output-available"}
      <div class="flex flex-col gap-3">
        {#each part.output.answers as answer, index (index)}
          <div class="flex flex-col gap-1">
            <p class="text-muted-foreground text-sm">{answer.question}</p>
            <p class="border-muted-foreground/30 text-foreground border-l-2 pl-3 text-sm">
              {answerLine(answer)}
            </p>
          </div>
        {/each}
      </div>
    {/if}
  {/snippet}
</ChainStep>
