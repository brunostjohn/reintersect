<script lang="ts">
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import type { MultiChoiceAnswer } from "./lib";
  import { m } from "@reintersect/copy/messages";
  import FreeTextRow from "./FreeTextRow.svelte";
  import { ANSWER_ECHO_MS, multiChoiceOutput, pendingAnswer, togglePick } from "./lib";
  import MultiChoiceHeader from "./MultiChoiceHeader.svelte";
  import ReplyRow from "./ReplyRow.svelte";
  import ReplyToggle from "./ReplyToggle.svelte";

  const { input, submit, skip }: ClientToolProps<"multiChoice"> = $props();

  let activeIndex = $state(0);
  let answers = $state<Partial<Record<number, MultiChoiceAnswer>>>({});
  let drafts = $state<Partial<Record<number, string>>>({});
  let picks = $state<Partial<Record<number, ReadonlyArray<string>>>>({});
  let isResolving = $state(false);
  let isAdvancing = $state(false);

  const questionCount = $derived(input.questions.length);
  const activeQuestion = $derived(input.questions[activeIndex]);
  const activeAnswer = $derived(answers[activeIndex]);
  const activeDraft = $derived(drafts[activeIndex] ?? "");
  const activePicks = $derived(picks[activeIndex] ?? []);
  const activePending = $derived(pendingAnswer(activeDraft, activePicks));

  const hasOtherUnresolved = $derived(
    input.questions.some((_, index) => index !== activeIndex && answers[index] === undefined),
  );

  const pillLabel = $derived.by(() => {
    if (activePending.selected !== "skipped") {
      return hasOtherUnresolved ? m.common_actions_next() : m.common_actions_done();
    }
    if (activeAnswer?.selected === "skipped") return m.common_status_skipped();

    return m.agents_multi_choice_skip();
  });

  const finalize = async () => {
    if (isResolving) return;

    isResolving = true;

    try {
      const output = multiChoiceOutput(input.questions, $state.snapshot(answers));
      const anyAnswered = output.answers.some((answer) => answer.selected !== "skipped");

      await (anyAnswered ? submit(output) : skip(output));
    } finally {
      isResolving = false;
    }
  };

  const resolveQuestion = async (answer: MultiChoiceAnswer) => {
    if (isResolving || isAdvancing) return;

    if (answer.selected === "reply") drafts[activeIndex] = undefined;

    answers[activeIndex] = answer;

    const nextUnresolved = input.questions.findIndex((_, index) => answers[index] === undefined);

    if (nextUnresolved === -1) {
      await finalize();

      return;
    }

    isAdvancing = true;

    await new Promise((resolve) => setTimeout(resolve, ANSWER_ECHO_MS));

    activeIndex = nextUnresolved;
    isAdvancing = false;
  };

  const handleToggle = (reply: string) => {
    picks[activeIndex] = togglePick({ replies: activeQuestion.replies, picks: activePicks, reply });
    drafts[activeIndex] = undefined;
    answers[activeIndex] = undefined;
  };

  const handleDraftChange = (value: string) => {
    drafts[activeIndex] = value;
    answers[activeIndex] = undefined;

    if (value.trim()) picks[activeIndex] = undefined;
  };

  const handleDraftFocus = () => {
    const selected = answers[activeIndex]?.selected;

    if (selected === "reply" || selected === "skipped") answers[activeIndex] = undefined;
  };
</script>

<div class="flex flex-col gap-2">
  <MultiChoiceHeader
    question={activeQuestion}
    {activeIndex}
    {questionCount}
    {isResolving}
    {isAdvancing}
    onPrevious={() => (activeIndex -= 1)}
    onNext={() => (activeIndex += 1)}
    onClose={() => void finalize()}
  />

  <div class="flex flex-col gap-1">
    {#if activeQuestion?.multiSelect}
      <fieldset class="flex min-w-0 flex-col gap-1" aria-label={activeQuestion.title}>
        {#each activeQuestion.replies as choice, replyIndex (choice.reply)}
          <ReplyToggle
            {choice}
            {replyIndex}
            isPicked={activePicks.includes(choice.reply)}
            disabled={isResolving || isAdvancing}
            onToggle={() => handleToggle(choice.reply)}
          />
        {/each}
      </fieldset>
    {:else}
      {#each activeQuestion?.replies ?? [] as choice, replyIndex (choice.reply)}
        <ReplyRow
          {choice}
          {replyIndex}
          isSelected={activeAnswer?.selected === "reply" && activeAnswer.reply === choice.reply}
          disabled={isResolving || isAdvancing}
          onSelect={() => void resolveQuestion({ selected: "reply", reply: choice.reply })}
        />
      {/each}
    {/if}

    <FreeTextRow
      questionIndex={activeIndex}
      draft={activeDraft}
      {pillLabel}
      isHighlighted={activeAnswer?.selected === "userTyped" || activeAnswer?.selected === "skipped"}
      disabled={isResolving}
      onFocus={handleDraftFocus}
      onDraftChange={handleDraftChange}
      onCommit={() => void resolveQuestion(activePending)}
    />
  </div>
</div>
