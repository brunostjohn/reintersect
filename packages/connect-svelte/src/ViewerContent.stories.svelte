<script module lang="ts">
  import type { ViewConversation, ViewReplyRow, ViewResources } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ViewerContent from "./ViewerContent.svelte";
  import ViewerConversation from "./ViewerConversation.svelte";
  import ViewerRepliesStoryHost from "./ViewerRepliesStoryHost.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { INTEGRATION_BLOCK_REPLIES, integrationBlockResources } from "./viewerBlockFixtures";
  import {
    BLOCK_REPLIES,
    BROKEN_REPLIES,
    CRAWLED_WHY,
    EMPTY_BODY_CONVERSATION,
    PREVIEW_REPLIES,
    PREVIEW_RESOURCES,
    RICH_CONVERSATION,
    RICH_REPLIES,
    RICH_RESOURCES,
  } from "./viewerContentFixtures";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const noop = () => {};

  interface ContentStory {
    readonly conversation?: ViewConversation;
    readonly rows?: ReadonlyArray<ViewReplyRow>;
    readonly resources?: ViewResources;
    readonly mode?: StoryMode;
  }

  const BLOCK_RESOURCES = integrationBlockResources(
    "https://picsum.photos/seed/viewer-canary/1600/900",
  );

  const UNSHARED_SCREEN_STUDIO: ViewResources = {
    ...PREVIEW_RESOURCES,
    screenStudio: EMPTY_VIEWER_RESOURCES.screenStudio,
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Content types",
    component: ViewerContent,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet contentStory({
  conversation = RICH_CONVERSATION,
  rows = RICH_REPLIES,
  resources = RICH_RESOURCES,
  mode = "seeded",
}: ContentStory)}
  <ViewerStoryFrame>
    <ViewerRepliesStoryHost {rows} {conversation} rowResources={resources} {mode}>
      {#snippet children(replies)}
        <ViewerConversation
          {conversation}
          failure={null}
          {replies}
          target={null}
          chatProvider="slack"
          archived={false}
          onRetry={noop}
        />
      {/snippet}
    </ViewerRepliesStoryHost>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Every content type"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getAllByTestId("connect-viewer-content").length).toBeGreaterThan(0);
    await expect(
      canvasElement.querySelectorAll("[data-type='mention'][data-mention-type='person']").length,
    ).toBeGreaterThan(0);
    await expect(canvasElement.querySelector("[data-mention-unavailable]")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-type='customEmoji']")).not.toBeNull();
    await expect(canvas.getAllByRole("button", { name: /View image/ }).length).toBeGreaterThan(1);
    await expect(canvasElement.querySelector("file[data-id='file_notes']")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-type='video'][data-id='file_repro']")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-type='videoMoment']")).not.toBeNull();
    await expect(canvas.getByText("The replicator restarts cleanly after the sweep.")).toBeVisible();
    await expect(
      canvasElement.querySelector("a[data-type='externalReference'][data-provider='github']"),
    ).toHaveAttribute("href", "https://github.com/acme/repo/pull/123");
    await expect(canvasElement.querySelector("[data-type='agentBlock']")).toBeNull();
    await expect(canvas.getByText("From #rocicorp-partners in Slack")).toBeVisible();
    await expect(canvas.queryByRole("note")).toBeNull();
    await expect(canvas.getByLabelText(":shipit:, 2 reactions")).toBeVisible();
    await waitFor(() =>
      expect(
        canvas.getAllByRole("button", { name: /reactions? to the highlighted text/ }).length,
      ).toBeGreaterThan(0),
    );
  }}
>
  {@render contentStory({})}
</Story>

<Story
  asChild
  name="Highlighted text reactions name who reacted"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [marker] = await canvas.findAllByRole("button", {
      name: /reactions? to the highlighted text/,
    });
    if (marker === undefined) throw new Error("no text reaction marker");

    await userEvent.click(marker);
    const card = await within(document.body).findByTestId("connect-viewer-text-reactions");
    await expect(within(card).getByText("Mara Quinn, Aaron Boodman · Rocicorp and 1 more")).toBeVisible();
    await expect(within(card).getByLabelText(":shipit:, 2 reactions")).toBeVisible();
  }}
>
  {@render contentStory({})}
</Story>

<Story
  asChild
  name="Crawled link previews and Screen Studio"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Replicator 0.25: shorter sweeps and a quieter cache"),
    ).toBeVisible();
    await expect(canvas.getByText("example.com")).toBeVisible();
    await expect(canvas.getByText(CRAWLED_WHY.line)).toBeVisible();
    await expect(canvas.getByText(CRAWLED_WHY.quote)).toBeVisible();
    await expect(
      canvasElement.querySelector("[data-web-card] img[src*='viewer-release']"),
    ).not.toBeNull();
    await expect(canvasElement.querySelector("[data-embed='screenStudio']")).not.toBeNull();
    await expect(
      canvasElement.querySelector("[data-embed='screenStudio'] img[src*='viewer-screen-studio']"),
    ).not.toBeNull();
    await expect(
      canvasElement.querySelector("[data-embed='screenStudio'] button[data-embed-play]"),
    ).not.toBeNull();
    await expect(canvas.getByText("Background reading:")).toBeVisible();
  }}
>
  {@render contentStory({ rows: PREVIEW_REPLIES, resources: PREVIEW_RESOURCES })}
</Story>

<Story
  asChild
  name="Screen Studio share the link cannot play"
  play={async ({ canvasElement }) => {
    const embed = await within(canvasElement).findByText("Sweep timing walkthrough");
    await expect(embed).toBeVisible();
    await expect(
      canvasElement.querySelector("[data-embed='screenStudio'] button[data-embed-play]"),
    ).toBeNull();
    await expect(
      canvasElement.querySelector("[data-embed='screenStudio'] img[src*='viewer-screen-studio']"),
    ).toBeNull();
  }}
>
  {@render contentStory({ rows: PREVIEW_REPLIES, resources: UNSHARED_SCREEN_STUDIO })}
</Story>

<Story asChild name="Every content type on a phone" globals={PHONE_VIEWPORT}>
  {@render contentStory({})}
</Story>

<Story
  asChild
  name="Tables and live embeds"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("table")).toBeVisible();
    await expect(canvas.getByText("Drain the sweep queue")).toBeVisible();
    await expect(canvasElement.querySelector("[data-embed='youtube']")).not.toBeNull();
    await expect(canvasElement.querySelector("iframe")).toBeNull();
  }}
>
  {@render contentStory({ rows: BLOCK_REPLIES })}
</Story>

<Story
  asChild
  name="Replies still loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-replies-loading")).toBeInTheDocument();
    await expect(canvasElement.querySelector("[data-type='customEmoji']")).not.toBeNull();
  }}
>
  {@render contentStory({ rows: [], mode: "pending" })}
</Story>

<Story
  asChild
  name="A reply that cannot render"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Couldn't show this reply.")).toBeVisible();
    await expect(canvas.getByText("This one still shows.")).toBeVisible();
  }}
>
  {@render contentStory({ rows: BROKEN_REPLIES })}
</Story>

<Story
  asChild
  name="Empty body"
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-type='mention']")).toBeNull();
    await expect(within(canvasElement).queryByRole("list", { name: "Reactions" })).toBeNull();
  }}
>
  {@render contentStory({ conversation: EMPTY_BODY_CONVERSATION, rows: [] })}
</Story>

<Story
  asChild
  name="Integration blocks shared read-only"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Canary has been healthy for 30 minutes.")).toBeVisible();
    await expect(canvas.getByText("Open in Vercel")).toBeVisible();
    await expect(canvas.queryByText("Promote")).toBeNull();
    await expect(canvasElement.querySelector("img[src*='viewer-canary']")).not.toBeNull();
    await expect(canvas.getByText("QA signed off on Friday. Docs and the changelog are ready.")).toBeVisible();
    await expect(canvas.getByText("Ship after the Monday standup.")).toBeVisible();
    await expect(canvas.getByText("Checkout errors in eu-west are back to normal.")).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-integration-block]")).toHaveLength(3);
  }}
>
  {@render contentStory({ rows: INTEGRATION_BLOCK_REPLIES, resources: BLOCK_RESOURCES })}
</Story>

<Story asChild name="Integration blocks shared read-only on a phone" globals={PHONE_VIEWPORT}>
  {@render contentStory({ rows: INTEGRATION_BLOCK_REPLIES, resources: BLOCK_RESOURCES })}
</Story>
