<script module lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { MultiChoiceQuestion } from "$lib/components/agents/clientTools/multiChoice/lib";
  import type { PartByType } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainItemDetailPlayground from "./ChainItemDetailPlayground.svelte";
  import { multiChoiceFixture, previewOf } from "./chainPreviewFixtures";
  import MultiChoicePart from "./MultiChoicePart.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Multi-choice step",
    component: MultiChoicePart,
  });

  type QuestionPart = PartByType<"tool-multiChoice">;

  type StoryDetail = "loading" | "error" | TranscriptPart;

  interface QuestionPartOptions {
    state: QuestionPart["state"];
    questions: ReadonlyArray<MultiChoiceQuestion>;
    answers?: ReadonlyArray<Record<string, unknown>>;
  }

  const PART_INDEX = 4;
  const DISCLOSURE_KEY = "choice-1";

  const SURFACE: MultiChoiceQuestion = {
    title: "Which surface should the terminal match?",
    replies: [
      {
        reply: "The card it sits in",
        replySubtitle: "Inherit the surface so it blends into every host.",
        recommended: true,
      },
      { reply: "A fixed dark slab", replySubtitle: "Always dark, whatever the theme is." },
    ],
  };

  const THEMED_SURFACES: MultiChoiceQuestion = {
    title: "Which surfaces should follow the new theme?",
    multiSelect: true,
    replies: [
      {
        reply: "Terminal",
        replySubtitle: "Command output and the attached shell.",
        recommended: true,
      },
      { reply: "Diff viewer", replySubtitle: "Changed files in pull requests and commits." },
      { reply: "File preview", replySubtitle: "Read-only files opened from the transcript." },
      { reply: "Browser", replySubtitle: "The preview pane for running apps." },
    ],
  };

  const questionPart = ({ state, questions, answers }: QuestionPartOptions) =>
    ({
      type: "tool-multiChoice",
      toolCallId: DISCLOSURE_KEY,
      state,
      input: { questions },
      ...(answers !== undefined && { output: { answers } }),
      ...(state === "output-error" && { errorText: "The prompt could not be shown." }),
    }) as unknown as QuestionPart;

  const ANSWERED = multiChoiceFixture("output-available");
  const PARTIAL: QuestionPart = {
    type: "tool-multiChoice",
    state: "output-available",
    toolCallId: DISCLOSURE_KEY,
    input: { questions: [undefined, { title: "Which surface?", replies: [undefined, {}] }] },
    output: {
      answers: [
        undefined,
        { question: "Which surface?", selected: "replies", replies: [undefined, "Terminal"] },
      ],
    },
  };
  const ANSWERED_PREVIEW = previewOf(ANSWERED, PART_INDEX);
  const ANSWERED_DETAIL = ANSWERED as unknown as TranscriptPart;
  const ASKING_PREVIEW = previewOf(multiChoiceFixture("input-available"), PART_INDEX);
  const STREAMING = multiChoiceFixture("input-streaming");

  const ASKING_MULTI_SELECT_PREVIEW = previewOf(
    questionPart({ state: "input-available", questions: [THEMED_SURFACES] }),
    PART_INDEX,
  );

  const SEVERAL_REPLIES = questionPart({
    state: "output-available",
    questions: [THEMED_SURFACES],
    answers: [
      {
        question: THEMED_SURFACES.title,
        selected: "replies",
        replies: ["Terminal", "Diff viewer", "Browser"],
      },
    ],
  });

  const MIXED = questionPart({
    state: "output-available",
    questions: [SURFACE, THEMED_SURFACES],
    answers: [
      { question: SURFACE.title, selected: "reply", reply: "The card it sits in" },
      {
        question: THEMED_SURFACES.title,
        selected: "replies",
        replies: ["Diff viewer", "File preview"],
      },
    ],
  });

  const ALL_SKIPPED = questionPart({
    state: "output-available",
    questions: [SURFACE, THEMED_SURFACES],
    answers: [
      { question: SURFACE.title, selected: "skipped" },
      { question: THEMED_SURFACES.title, selected: "skipped" },
    ],
  });

  const FAILED_PREVIEW = previewOf(
    questionPart({ state: "output-error", questions: [THEMED_SURFACES] }),
    PART_INDEX,
  );
</script>

{#snippet step(
  part: PartByType<"tool-multiChoice">,
  detail: StoryDetail,
  openKey: string | undefined,
  shimmer: boolean,
)}
  <div class="bg-background mx-auto max-w-xl p-4">
    <ChainItemDetailPlayground {detail} {openKey}>
      <MultiChoicePart
        {part}
        partIndex={PART_INDEX}
        isLast
        {shimmer}
        disclosureKey={DISCLOSURE_KEY}
      />
    </ChainItemDetailPlayground>
  </div>
{/snippet}

{#snippet answeredStep(part: QuestionPart)}
  {@render step(
    previewOf(part, PART_INDEX),
    part as unknown as TranscriptPart,
    DISCLOSURE_KEY,
    false,
  )}
{/snippet}

<Story name="Streaming" asChild>{@render step(STREAMING, "loading", undefined, true)}</Story>

<Story name="Asking" asChild>{@render step(ASKING_PREVIEW, "loading", undefined, true)}</Story>

<Story name="Asking a multi-select question" asChild>
  {@render step(ASKING_MULTI_SELECT_PREVIEW, "loading", undefined, true)}
</Story>

<Story name="Answered collapsed" asChild>
  {@render step(ANSWERED_PREVIEW, ANSWERED_DETAIL, undefined, false)}
</Story>

<Story name="Answered expanded" asChild>
  {@render step(ANSWERED_PREVIEW, ANSWERED_DETAIL, DISCLOSURE_KEY, false)}
</Story>

<Story name="Several replies" asChild>{@render answeredStep(SEVERAL_REPLIES)}</Story>

<Story name="Partial streamed answers" asChild>{@render answeredStep(PARTIAL)}</Story>

<Story name="Empty output" asChild>
  {@render answeredStep({ ...PARTIAL, input: undefined, output: undefined })}
</Story>

<Story name="Mixed prompt" asChild>{@render answeredStep(MIXED)}</Story>

<Story name="All skipped" asChild>{@render answeredStep(ALL_SKIPPED)}</Story>

<Story name="Detail loading" asChild>
  {@render step(ANSWERED_PREVIEW, "loading", DISCLOSURE_KEY, false)}
</Story>

<Story name="Detail failed" asChild>
  {@render step(ANSWERED_PREVIEW, "error", DISCLOSURE_KEY, false)}
</Story>

<Story name="Questions failed" asChild>
  {@render step(FAILED_PREVIEW, "loading", undefined, false)}
</Story>

<Story name="Without a detail scope" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <MultiChoicePart part={ANSWERED} partIndex={PART_INDEX} isLast shimmer={false} />
  </div>
</Story>
