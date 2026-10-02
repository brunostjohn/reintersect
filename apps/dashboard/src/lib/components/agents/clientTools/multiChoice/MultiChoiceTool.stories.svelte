<script module lang="ts">
  import type { MultiChoiceInput, MultiChoiceQuestion } from "./lib";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import MultiChoiceTool from "./MultiChoiceTool.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Question card",
    parameters: { layout: "fullscreen" },
  });

  interface CardStory {
    input: MultiChoiceInput;
    sending?: boolean;
  }

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const SURFACE: MultiChoiceQuestion = {
    title: "Which surface should the terminal match?",
    subtitle: "It sits inside cards and inside the side panel.",
    replies: [
      {
        reply: "The card it sits in",
        replySubtitle: "Inherit the surface so it blends into every host.",
        recommended: true,
      },
      { reply: "A fixed dark slab", replySubtitle: "Always dark, whatever the theme is." },
    ],
  };

  const CONTAINMENT: MultiChoiceQuestion = {
    title: "Keep wheel containment?",
    replies: [
      { reply: "Yes", replySubtitle: "Scrolling the terminal never scrolls the page." },
      { reply: "No", replySubtitle: "The page takes over at the end of the output." },
    ],
  };

  const THEMED_SURFACES: MultiChoiceQuestion = {
    title: "Which surfaces should follow the new theme?",
    subtitle: "Anything left out keeps its current colours.",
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

  const SINGLE_PROMPT: MultiChoiceInput = { questions: [SURFACE, CONTAINMENT] };
  const MULTI_PROMPT: MultiChoiceInput = { questions: [THEMED_SURFACES] };
  const MIXED_PROMPT: MultiChoiceInput = { questions: [SURFACE, THEMED_SURFACES] };

  const settle = async () => {};
  const neverSettle = () => new Promise<void>(() => {});

  const pickFirstAndThird = async ({ canvasElement }: PlayContext) => {
    const [first, , third] = within(canvasElement).getAllByRole("checkbox");

    await userEvent.click(first);
    await userEvent.click(third);
  };

  const answerFirstThenPick = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: /The card it sits in/ }));

    const [first, second] = await canvas.findAllByRole("checkbox");

    await userEvent.click(first);
    await userEvent.click(second);
  };

  const pickThenType = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const [first] = canvas.getAllByRole("checkbox");

    await userEvent.click(first);
    await userEvent.type(
      canvas.getByPlaceholderText(m.agents_multi_choice_free_text_placeholder()),
      "Only the terminal for now",
    );
  };

  const confirmPicks = async (context: PlayContext) => {
    await pickFirstAndThird(context);
    await userEvent.click(
      within(context.canvasElement).getByRole("button", { name: m.common_actions_done() }),
    );
  };
</script>

{#snippet card({ input, sending = false }: CardStory)}
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <div
        class="border-card-foreground/15 bg-primary-foreground text-primary relative w-full rounded-3xl border p-2 shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      >
        <MultiChoiceTool
          {input}
          submit={sending ? neverSettle : settle}
          skip={settle}
          chatId="story-conversation"
          messageId="story-message"
          toolCallId="story-question"
          startedByMe
        />
      </div>
    </div>
  </main>
{/snippet}

<Story asChild name="Single choice">{@render card({ input: SINGLE_PROMPT })}</Story>

<Story asChild name="Multi-select, nothing picked">{@render card({ input: MULTI_PROMPT })}</Story>

<Story asChild name="Multi-select, several picked" play={pickFirstAndThird}>
  {@render card({ input: MULTI_PROMPT })}
</Story>

<Story asChild name="Multi-select, typed instead" play={pickThenType}>
  {@render card({ input: MULTI_PROMPT })}
</Story>

<Story asChild name="Mixed prompt">{@render card({ input: MIXED_PROMPT })}</Story>

<Story asChild name="Mixed prompt, multi-select question" play={answerFirstThenPick}>
  {@render card({ input: MIXED_PROMPT })}
</Story>

<Story asChild name="Multi-select, sending" play={confirmPicks}>
  {@render card({ input: MULTI_PROMPT, sending: true })}
</Story>
