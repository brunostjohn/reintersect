<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { STORY_LIVE_PAGE_ROWS, STORY_LIVE_PREVIEW_ROWS } from "./livePaging";
  import StoryLiveBlock from "./StoryLiveBlock.svelte";
  import StoryLivePlayground from "./StoryLivePlayground.svelte";
  import { LIVE_STORY_ID } from "./storyLiveFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Aside/Live panels",
    component: StoryLiveBlock,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const ASIDE = "19rem";

  const rowCount = (canvasElement: HTMLElement, kind: string) =>
    canvasElement.querySelectorAll(`[data-story-live-row="${kind}"]`).length;

  const rendersNothing = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-document-revealed]")).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-story-live-block]")).toBeNull();
  };

  const offersRetry = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText(m.stories_document_live_failed())).toBeVisible());
    await expect(canvas.getByRole("button", { name: m.common_actions_try_again() })).toBeVisible();
  };
</script>

<Story
  name="Conversations, populated"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText("Offline sync for the iOS app")).toBeVisible());
    await expect(canvas.queryByText(m.stories_document_live_show_more())).toBeNull();
  }}
>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="Conversations, many rows paging"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const showMore = () => canvas.getByRole("button", { name: m.stories_document_live_show_more() });

    await canvas.findByText("Offline sync for the iOS app");
    await expect(rowCount(canvasElement, "conversation")).toBe(STORY_LIVE_PREVIEW_ROWS);
    await waitFor(() => expect(showMore()).toBeVisible());
    await userEvent.click(showMore());
    await waitFor(() => expect(canvas.getByText("App Store screenshots")).toBeVisible());
    await expect(rowCount(canvasElement, "conversation")).toBe(
      STORY_LIVE_PREVIEW_ROWS + STORY_LIVE_PAGE_ROWS,
    );
    await waitFor(() => expect(showMore()).toBeVisible());
  }}
>
  <StoryLivePlayground scenario="many" width={ASIDE}>
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Conversations, empty" play={rendersNothing}>
  <StoryLivePlayground scenario="empty" width={ASIDE}>
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Conversations, loading" play={rendersNothing}>
  <StoryLivePlayground scenario="loading" width={ASIDE}>
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Conversations, error" play={offersRetry}>
  <StoryLivePlayground scenario="error" width={ASIDE}>
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Conversations, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="Decisions, populated"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText("Drop iOS 17 support")).toBeVisible());
    await waitFor(() => expect(canvas.getByText(m.common_labels_superseded())).toBeVisible());
  }}
>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Decisions, many rows paging">
  <StoryLivePlayground scenario="many" width={ASIDE}>
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Decisions, empty" play={rendersNothing}>
  <StoryLivePlayground scenario="empty" width={ASIDE}>
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Decisions, loading" play={rendersNothing}>
  <StoryLivePlayground scenario="loading" width={ASIDE}>
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Decisions, error" play={offersRetry}>
  <StoryLivePlayground scenario="error" width={ASIDE}>
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="People, populated"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText("Grace Hopper")).toBeVisible());
    await expect(rowCount(canvasElement, "person")).toBe(3);
    await expect(canvas.queryByText(m.stories_document_live_show_more())).toBeNull();
  }}
>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="People, eight participants"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByText("Lena Fischer")).toBeVisible());
    await expect(rowCount(canvasElement, "person")).toBe(8);
  }}
>
  <StoryLivePlayground scenario="many" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="People, empty" play={rendersNothing}>
  <StoryLivePlayground scenario="empty" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="People, loading" play={rendersNothing}>
  <StoryLivePlayground scenario="loading" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="People, error" play={offersRetry}>
  <StoryLivePlayground scenario="error" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="Activity, populated"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(m.stories_document_live_activity_caption()),
    ).toBeInTheDocument();
  }}
>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Activity, empty" play={rendersNothing}>
  <StoryLivePlayground scenario="empty" width={ASIDE}>
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Activity, loading" play={rendersNothing}>
  <StoryLivePlayground scenario="loading" width={ASIDE}>
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Activity, error" play={offersRetry}>
  <StoryLivePlayground scenario="error" width={ASIDE}>
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Activity, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="Settled, populated"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByText("The mobile app ships every second Thursday."),
      ).toBeVisible(),
    );
  }}
>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Settled, many rows paging">
  <StoryLivePlayground scenario="many" width={ASIDE}>
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Settled, empty" play={rendersNothing}>
  <StoryLivePlayground scenario="empty" width={ASIDE}>
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Settled, loading" play={rendersNothing}>
  <StoryLivePlayground scenario="loading" width={ASIDE}>
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Settled, error" play={offersRetry}>
  <StoryLivePlayground scenario="error" width={ASIDE}>
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="Every panel, first paint"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-document-revealed]")).not.toBeNull(),
    );
    await expect(rowCount(canvasElement, "conversation")).toBe(STORY_LIVE_PREVIEW_ROWS);
    await expect(rowCount(canvasElement, "decision")).toBe(STORY_LIVE_PREVIEW_ROWS);
    await expect(rowCount(canvasElement, "person")).toBe(3);
    await expect(rowCount(canvasElement, "settled")).toBe(STORY_LIVE_PREVIEW_ROWS);
  }}
>
  <StoryLivePlayground scenario="populated" readiness width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story
  name="Every panel, still loading after the cap"
  play={async ({ canvasElement }) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-story-document-revealed]")).not.toBeNull(),
      { timeout: 3000 },
    );
    await expect(canvasElement.querySelectorAll("[data-story-live-block]")).toHaveLength(0);
  }}
>
  <StoryLivePlayground scenario="loading" readiness width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Every panel, populated">
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>

<Story name="Every panel, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated" width={ASIDE}>
    <StoryLiveBlock kind="people" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="conversations" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="decisions" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="activity" storyId={LIVE_STORY_ID} />
    <StoryLiveBlock kind="settled" storyId={LIVE_STORY_ID} />
  </StoryLivePlayground>
</Story>
