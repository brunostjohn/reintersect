<script module lang="ts">
  import type {
    StoryDocumentChromeSlot,
    StoryEditorSlot,
  } from "$lib/components/stories/document/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryTypingContext from "$lib/components/stories/document/StoryTypingContext.svelte";
  import StoryScreenLocalEditor from "./StoryScreenLocalEditor.svelte";
  import StoryScreenPlayground from "./StoryScreenPlayground.svelte";
  import StoryScreenView from "./StoryScreenView.svelte";
  import {
    SCREEN_LIVE_END_DOC,
    SCREEN_LONG_STORY_DOC,
    SCREEN_PHASE_CHANGES,
    SCREEN_PRESENCE_AGENT_WRITING,
    SCREEN_PRESENCE_PEOPLE,
    SCREEN_REACTIONS,
    SCREEN_STORY_DOC,
    SCREEN_STORY_ID,
    SCREEN_TITLE_ONLY_DOC,
    SCREEN_TRAILING_EMPTY_DOC,
    screenStory,
  } from "./storyScreenFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story screen",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const STORY = screenStory();

  const EMPTY_STORY = screenStory({
    phase: "discussing",
    waitingOnMemberIds: [],
    participantMemberIds: [],
    whereStands: null,
  });

  const noop = () => undefined;

  const COMMON = {
    storyId: SCREEN_STORY_ID,
    memoKey: "story:fixture",
    unavailable: false,
    loadFailed: false,
    phaseChanges: SCREEN_PHASE_CHANGES,
    reactions: SCREEN_REACTIONS,
    onreact: noop,
    onunreact: noop,
    onmerge: noop,
    onretry: noop,
    onretrycollab: noop,
  } as const;

  const CONTEXT_TAB = m.stories_page_tab({ tab: "context" });

  const BODY_HINT = m.editor_stories_body_placeholder();

  const liveEnd = async (canvasElement: HTMLElement) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-live] [data-story-end]")).not.toBeNull(),
    );

    return canvasElement.querySelector<HTMLElement>("[data-story-end]");
  };

  const invitesWriting = async ({ canvasElement }: PlayContext) => {
    const end = await liveEnd(canvasElement);

    await expect(end?.dataset.storyEnd).toBe("empty");
    await expect(await within(canvasElement).findByText(BODY_HINT)).toBeVisible();
  };

  const hintsOnTheEmptyLine = async ({ canvasElement }: PlayContext) => {
    const end = await liveEnd(canvasElement);

    await expect(end?.dataset.storyEnd).toBe("written");
    await expect(within(canvasElement).queryByText(BODY_HINT)).toBeNull();
    await expect(
      canvasElement.querySelector(`.ProseMirror p.is-empty[data-placeholder="${BODY_HINT}"]`),
    ).not.toBeNull();

    await userEvent.click(end ?? canvasElement);
    await waitFor(() =>
      expect(canvasElement.querySelector(".ProseMirror")?.contains(document.activeElement)).toBe(
        true,
      ),
    );

    const hints = canvasElement.querySelectorAll<HTMLElement>(".ProseMirror [data-placeholder]");

    await expect(hints).toHaveLength(1);
    await expect(hints.item(0).dataset.placeholder).toBe(BODY_HINT);
  };

  const typingBar = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-story-typing-context]");

  const barShows = (canvasElement: HTMLElement) =>
    waitFor(() => expect(typingBar(canvasElement)?.getAttribute("aria-hidden")).toBe("false"));

  const edgesOf = (element: Element | null) => element?.getBoundingClientRect();

  const restsBelowReactions = async ({ canvasElement }: PlayContext) => {
    const end = await liveEnd(canvasElement);

    await userEvent.click(end ?? canvasElement);
    await barShows(canvasElement);

    const scroller = canvasElement.querySelector("main");

    scroller?.scrollTo({ top: scroller.scrollHeight });

    await waitFor(() => {
      const bar = edgesOf(typingBar(canvasElement));
      const reactions = edgesOf(canvasElement.querySelector("[data-story-reactions]"));

      expect(bar?.top ?? 0).toBeGreaterThanOrEqual((reactions?.bottom ?? Infinity) - 1);
    });
  };

  const pinsMidStory = async ({ canvasElement }: PlayContext) => {
    await liveEnd(canvasElement);

    const [line] = await within(canvasElement).findAllByText(
      /Grace is reviewing the onboarding screens/,
    );

    await userEvent.click(line ?? canvasElement);
    await barShows(canvasElement);
    await waitFor(() => {
      const bar = edgesOf(typingBar(canvasElement));
      const scroller = edgesOf(canvasElement.querySelector("main"));

      expect(Math.abs((bar?.bottom ?? 0) - (scroller?.bottom ?? Infinity))).toBeLessThanOrEqual(1);
    });
  };

  const keepsTheGapQuiet = async ({ canvasElement }: PlayContext) => {
    const end = await liveEnd(canvasElement);

    await expect(end?.dataset.storyEnd).toBe("written");
    await expect(within(canvasElement).queryByText(BODY_HINT)).toBeNull();
    await userEvent.click(end ?? canvasElement);
    await waitFor(() =>
      expect(canvasElement.querySelector(".ProseMirror")?.contains(document.activeElement)).toBe(
        true,
      ),
    );
    await expect(canvasElement.querySelector(".ProseMirror p.is-empty")).toBeNull();
  };

  const readsDocument = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Mobile app launch" }),
    ).toBeVisible();
    await expect(await canvas.findByText("Waiting on Grace")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: m.stories_row_actions() })).toHaveLength(1);
    await expect(
      await canvas.findByRole("heading", { name: m.stories_page_history_title() }),
    ).toBeVisible();
  };

  const showsNotice =
    (text: string) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(await within(canvasElement).findByText(text)).toBeVisible();
    };

  const showsLocks = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: m.stories_page_history_show_all(),
      }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-history-lock]")).not.toBeNull(),
    );
  };

  const keepsOnlyStatus = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("heading", { name: m.stories_page_status_title() }),
    ).toBeVisible();
    await expect(canvasElement.querySelector("[data-story-live-block]")).toBeNull();
    await expect(canvasElement.querySelector("[data-story-history]")).toBeNull();
  };

  const opensContext = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("tab", { name: CONTEXT_TAB }));
    await waitFor(() => expect(canvas.getAllByRole("tab", { selected: true })).toHaveLength(1));
    await expect(canvas.getByRole("tab", { selected: true })).toHaveAccessibleName(CONTEXT_TAB);
    await expect(
      await canvas.findByRole("heading", { name: m.stories_page_status_title() }),
    ).toBeVisible();
  };

  const startsOnContext = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("tab", { selected: true })).toHaveAccessibleName(
      CONTEXT_TAB,
    );
    await expect(
      await canvas.findByRole("heading", { name: m.stories_page_history_title() }),
    ).toBeVisible();
  };
</script>

{#snippet localEditor({ onready }: StoryEditorSlot)}
  <StoryScreenLocalEditor content={SCREEN_STORY_DOC} {onready} />
{/snippet}

{#snippet longEditor({ onready }: StoryEditorSlot)}
  <StoryScreenLocalEditor content={SCREEN_LONG_STORY_DOC} {onready} />
{/snippet}

{#snippet typingChrome({ controller, live }: StoryDocumentChromeSlot)}
  <StoryTypingContext
    editor={live && controller?.isAttached ? controller.editor : null}
    focused={controller?.isFocused ?? false}
    audienceGate={null}
  />
{/snippet}

{#snippet emptyEditor({ onready }: StoryEditorSlot)}
  <StoryScreenLocalEditor content={SCREEN_TITLE_ONLY_DOC} {onready} />
{/snippet}

{#snippet trailingEmptyEditor({ onready }: StoryEditorSlot)}
  <StoryScreenLocalEditor content={SCREEN_TRAILING_EMPTY_DOC} {onready} />
{/snippet}

{#snippet liveEndEditor({ onready }: StoryEditorSlot)}
  <StoryScreenLocalEditor content={SCREEN_LIVE_END_DOC} {onready} />
{/snippet}

{#snippet movingEditor({ onready }: StoryEditorSlot)}
  <StoryScreenLocalEditor content={SCREEN_STORY_DOC} {onready} readOnly />
{/snippet}

<Story name="Populated" play={readsDocument}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
    />
  </StoryScreenPlayground>
</Story>

<Story
  name="Live"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-live]")).not.toBeNull(),
    );
    await expect(canvasElement.querySelector('[data-story-layer="static"]')).toBeNull();
  }}
>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={localEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Long story, many sources">
  <StoryScreenPlayground sources="many">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_LONG_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={longEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Gated content" play={showsLocks}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Empty story" play={keepsOnlyStatus}>
  <StoryScreenPlayground sources="empty">
    <StoryScreenView
      {...COMMON}
      story={EMPTY_STORY}
      content={SCREEN_TITLE_ONLY_DOC}
      phaseChanges={[]}
      reactions={[]}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Empty story, writing" play={invitesWriting}>
  <StoryScreenPlayground sources="empty">
    <StoryScreenView
      {...COMMON}
      story={EMPTY_STORY}
      content={SCREEN_TITLE_ONLY_DOC}
      phaseChanges={[]}
      reactions={[]}
      live
      notice="none"
      presence={[]}
      editor={emptyEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Trailing empty line" play={hintsOnTheEmptyLine}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_TRAILING_EMPTY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={trailingEmptyEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Ends before live blocks" play={keepsTheGapQuiet}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_LIVE_END_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={liveEndEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Typing at the end" play={restsBelowReactions}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={localEditor}
      chrome={typingChrome}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Typing mid-story" play={pinsMidStory}>
  <StoryScreenPlayground sources="many">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_LONG_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={longEditor}
      chrome={typingChrome}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Panels still loading" play={keepsOnlyStatus}>
  <StoryScreenPlayground sources="loading">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_TITLE_ONLY_DOC}
      phaseChanges={[]}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Panels failed">
  <StoryScreenPlayground sources="error">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Agent writing">
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={screenStory({ phase: "doing", waitingOnMemberIds: [] })}
      content={SCREEN_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_AGENT_WRITING}
      editor={localEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Offline" play={showsNotice(m.stories_page_collab_offline())}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="offline"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Still connecting" play={showsNotice(m.stories_page_collab_trying())}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="trying"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Outdated" play={showsNotice(m.stories_page_collab_outdated())}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="outdated"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story
  name="Moving to a new view"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelector("[data-story-live] .ProseMirror[contenteditable='false']"),
      ).not.toBeNull(),
    );
    await waitFor(
      async () =>
        expect(await within(canvasElement).findByText(m.stories_page_collab_trying())).toBeVisible(),
      { timeout: 7000 },
    );
  }}
>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live
      notice="trying"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={movingEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story
  name="Access changed"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-skeleton]")).not.toBeNull(),
    );
    await expect(within(canvasElement).queryByText("Mobile app launch")).toBeNull();
  }}
>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={undefined}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Unavailable" play={showsNotice(m.stories_page_unavailable())}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={undefined}
      content={undefined}
      unavailable
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story
  name="Loading"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-skeleton]")).not.toBeNull(),
    );
  }}
>
  <StoryScreenPlayground reads="loading">
    <StoryScreenView
      {...COMMON}
      story={undefined}
      content={undefined}
      reactions={undefined}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Load failed" play={showsNotice(m.stories_page_load_failed())}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_TITLE_ONLY_DOC}
      loadFailed
      live={false}
      notice="offline"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Reads failed">
  <StoryScreenPlayground reads="error">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      reactions={undefined}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Light" parameters={LIGHT} play={readsDocument}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={localEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Light offline" parameters={LIGHT} play={showsNotice(m.stories_page_collab_offline())}>
  <StoryScreenPlayground>
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="offline"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone" globals={PHONE}>
  <StoryScreenPlayground width="100%">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={localEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, switching to context" globals={PHONE} play={opensContext}>
  <StoryScreenPlayground width="100%">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live={false}
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, context" globals={PHONE} play={startsOnContext}>
  <StoryScreenPlayground width="100%">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      tab="context"
      live={false}
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, context, light" globals={PHONE} parameters={LIGHT}>
  <StoryScreenPlayground width="100%">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      tab="context"
      live={false}
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, long story" globals={PHONE}>
  <StoryScreenPlayground width="100%" sources="many">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_LONG_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={longEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, long story context" globals={PHONE}>
  <StoryScreenPlayground width="100%" sources="many">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_LONG_STORY_DOC}
      tab="context"
      live={false}
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, empty story" globals={PHONE}>
  <StoryScreenPlayground width="100%" sources="empty">
    <StoryScreenView
      {...COMMON}
      story={EMPTY_STORY}
      content={SCREEN_TITLE_ONLY_DOC}
      phaseChanges={[]}
      reactions={[]}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, typing at the end" globals={PHONE} play={restsBelowReactions}>
  <StoryScreenPlayground width="100%">
    <StoryScreenView
      {...COMMON}
      story={STORY}
      content={SCREEN_STORY_DOC}
      live
      notice="none"
      presence={SCREEN_PRESENCE_PEOPLE}
      editor={localEditor}
      chrome={typingChrome}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, empty story, writing" globals={PHONE} play={invitesWriting}>
  <StoryScreenPlayground width="100%" sources="empty">
    <StoryScreenView
      {...COMMON}
      story={EMPTY_STORY}
      content={SCREEN_TITLE_ONLY_DOC}
      phaseChanges={[]}
      reactions={[]}
      live
      notice="none"
      presence={[]}
      editor={emptyEditor}
    />
  </StoryScreenPlayground>
</Story>

<Story
  name="Phone, loading"
  globals={PHONE}
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-skeleton]")).not.toBeNull(),
    );
  }}
>
  <StoryScreenPlayground width="100%" reads="loading">
    <StoryScreenView
      {...COMMON}
      story={undefined}
      content={undefined}
      reactions={undefined}
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>

<Story name="Phone, unavailable" globals={PHONE} play={showsNotice(m.stories_page_unavailable())}>
  <StoryScreenPlayground width="100%">
    <StoryScreenView
      {...COMMON}
      story={undefined}
      content={undefined}
      unavailable
      live={false}
      notice="none"
      presence={[]}
    />
  </StoryScreenPlayground>
</Story>
