<script lang="ts">
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import type { MultiChoiceAnswer } from "./lib";
  import { m } from "@reintersect/copy/messages";
  import FreeTextRow from "./FreeTextRow.svelte";
  import { ANSWER_ECHO_MS } from "./lib";
  import MultiChoiceHeader from "./MultiChoiceHeader.svelte";
  import ReplyRow from "./ReplyRow.svelte";

  const { input, submit, skip }: ClientToolProps<"multiChoice"> = $props();

  let activeIndex = $state(0);
  let answers = $state<Partial<Record<number, MultiChoiceAnswer>>>({});
  let drafts = $state<Partial<Record<number, string>>>({});
  let isResolving = $state(false);
  let isAdvancing = $state(false);

  const questionCount = $derived(input.questions.length);
  const activeQuestion = $derived(input.questions[activeIndex]);
  const activeAnswer = $derived(answers[activeIndex]);
  const activeDraft = $derived(drafts[activeIndex] ?? "");

  const hasOtherUnresolved = $derived(
    input.questions.some((_, index) => index !== activeIndex && answers[index] === undefined),
  );

  const typedPillLabel = $derived.by(() => {
    if (activeDraft.trim()) {
      return hasOtherUnresolved ? m.common_actions_next() : m.common_actions_done();
    }
    if (activeAnswer?.selected === "skipped") return m.common_status_skipped();

    return m.agents_multi_choice_skip();
  });

  const buildOutput = (fallback: MultiChoiceAnswer) => ({
    answers: input.questions.map((question, index) => ({
      question: question.title,
      ...(answers[index] ?? fallback),
    })),
  });

  const finalize = async (output: { answers: ReturnType<typeof buildOutput>["answers"] }) => {
    if (isResolving) return;

    isResolving = true;

    try {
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
      await finalize(buildOutput({ selected: "skipped" }));

      return;
    }

    isAdvancing = true;

    await new Promise((resolve) => setTimeout(resolve, ANSWER_ECHO_MS));

    activeIndex = nextUnresolved;
    isAdvancing = false;
  };

  const handleDraftChange = (value: string) => {
    drafts[activeIndex] = value;
    answers[activeIndex] = undefined;
  };

  const handleDraftFocus = () => {
    const selected = answers[activeIndex]?.selected;

    if (selected === "reply" || selected === "skipped") answers[activeIndex] = undefined;
  };

  const handleTypedPill = async () => {
    const typed = activeDraft.trim();

    await resolveQuestion(
      typed ? { selected: "userTyped", answer: typed } : { selected: "skipped" },
    );
  };

  const closeAll = async () => {
    await finalize(buildOutput({ selected: "skipped" }));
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
    onClose={() => void closeAll()}
  />

  <div class="flex flex-col gap-1">
    {#each activeQuestion?.replies ?? [] as choice, replyIndex (choice.reply)}
      <ReplyRow
        {choice}
        {replyIndex}
        isSelected={activeAnswer?.selected === "reply" && activeAnswer.reply === choice.reply}
        disabled={isResolving || isAdvancing}
        onSelect={() => void resolveQuestion({ selected: "reply", reply: choice.reply })}
      />
    {/each}

    <FreeTextRow
      questionIndex={activeIndex}
      draft={activeDraft}
      pillLabel={typedPillLabel}
      isHighlighted={activeAnswer?.selected === "userTyped" || activeAnswer?.selected === "skipped"}
      disabled={isResolving}
      onFocus={handleDraftFocus}
      onDraftChange={handleDraftChange}
      onCommit={() => void handleTypedPill()}
    />
  </div>
</div>
