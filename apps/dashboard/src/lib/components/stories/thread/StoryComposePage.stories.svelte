<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Option } from "effect";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import StoryScreenPlayground from "$lib/components/stories/page/StoryScreenPlayground.svelte";
  import StoryScreenView from "$lib/components/stories/page/StoryScreenView.svelte";
  import {
    SCREEN_REACTIONS,
    SCREEN_STORY_DOC,
    SCREEN_STORY_ID,
    screenStory,
  } from "$lib/components/stories/page/storyScreenFixtures";
  import StoryComposeSwap from "./StoryComposeSwap.svelte";
  import { storyComposeView } from "./storyCompose";
  import { COMPOSE_PROMPT, COMPOSE_SCREENS, composeScreenStory } from "./storyComposeFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Find a thread/Story page",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  type ComposeScreenStory = ReturnType<typeof composeScreenStory>;

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const SWAP_DELAY_MS = 2500;

  const noop = () => undefined;

  const onretrycompose = fn();

  const ondismisscompose = fn();

  const COMMON = {
    storyId: SCREEN_STORY_ID,
    memoKey: "story:fixture",
    unavailable: false,
    loadFailed: false,
    live: false,
    notice: "none",
    presence: [],
    phaseChanges: [],
    onreact: noop,
    onunreact: noop,
    onmerge: noop,
    onretry: noop,
    onretrycollab: noop,
  } as const;

  const WRITTEN = screenStory();

  const WRITING_WRITTEN = composeScreenStory({
    state: "writing",
    title: WRITTEN.title,
    emoji: WRITTEN.emoji,
  });

  const composeOf = (story: ComposeScreenStory) => ({
    view: Option.getOrThrow(storyComposeView(story)),
    retry: onretrycompose,
    dismiss: ondismisscompose,
  });

  const showsFinding = async ({ canvasElement }: PlayContext) => {
    await expect(
      await within(canvasElement).findByText(
        m.stories_page_compose_finding({ prompt: COMPOSE_PROMPT }),
      ),
    ).toBeVisible();
    await expect(canvasElement.querySelector("[data-story-header-actions]")).toBeNull();
    await expect(canvasElement.querySelector("[data-story-layer='live']")).toBeNull();
  };

  const retriesAndDismisses = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.stories_thread_failed())).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: m.common_actions_try_again() }));
    await expect(onretrycompose).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: m.common_actions_dismiss() }));
    await expect(ondismisscompose).toHaveBeenCalled();
  };

  const swapsOnce = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.stories_page_compose_writing())).toBeVisible();
    await waitFor(
      () => expect(canvasElement.querySelector("[data-story-compose-status]")).toBeNull(),
      { timeout: SWAP_DELAY_MS * 2 },
    );
    await expect(canvasElement.querySelector("[data-story-header-actions]")).not.toBeNull();
  };
</script>

{#snippet page(story: ComposeScreenStory)}
  <StoryScreenView
    {...COMMON}
    {story}
    content={undefined}
    reactions={undefined}
    compose={composeOf(story)}
  />
{/snippet}

<Story name="Finding" play={showsFinding}>
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.finding)}
  </StoryScreenPlayground>
</Story>

<Story name="Finding, long description">
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.findingLong)}
  </StoryScreenPlayground>
</Story>

<Story name="Writing, sources arriving">
  <StoryScreenPlayground> {@render page(COMPOSE_SCREENS.writing)} </StoryScreenPlayground>
</Story>

<Story name="Couldn't find conversations">
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.empty)}
  </StoryScreenPlayground>
</Story>

<Story name="Couldn't make the story" play={retriesAndDismisses}>
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.failed)}
  </StoryScreenPlayground>
</Story>

<Story name="Stories turned off">
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.storiesOff)}
  </StoryScreenPlayground>
</Story>

<Story name="Writing, then written" play={swapsOnce}>
  <StoryScreenPlayground>
    <StoryComposeSwap delayMs={SWAP_DELAY_MS}>
      {#snippet children(written)}
        <StoryScreenView
          {...COMMON}
          story={written ? WRITTEN : WRITING_WRITTEN}
          content={written ? SCREEN_STORY_DOC : undefined}
          reactions={written ? SCREEN_REACTIONS : undefined}
          compose={written ? undefined : composeOf(WRITING_WRITTEN)}
        />
      {/snippet}
    </StoryComposeSwap>
  </StoryScreenPlayground>
</Story>

<Story name="Phone, finding" globals={PHONE}>
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.finding)}
  </StoryScreenPlayground>
</Story>

<Story name="Phone, writing" globals={PHONE}>
  <StoryScreenPlayground> {@render page(COMPOSE_SCREENS.writing)} </StoryScreenPlayground>
</Story>

<Story name="Phone, couldn't make the story" globals={PHONE}>
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.failed)}
  </StoryScreenPlayground>
</Story>

<Story name="Light, writing" parameters={LIGHT}>
  <StoryScreenPlayground> {@render page(COMPOSE_SCREENS.writing)} </StoryScreenPlayground>
</Story>

<Story name="Light, couldn't find conversations" parameters={LIGHT}>
  <StoryScreenPlayground sources="empty">
    {@render page(COMPOSE_SCREENS.empty)}
  </StoryScreenPlayground>
</Story>
