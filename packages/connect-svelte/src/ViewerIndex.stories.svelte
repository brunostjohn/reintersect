<script module lang="ts">
  import type { ViewConversationSummary, ViewerAnchor } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import ViewerIndex from "./ViewerIndex.svelte";
  import ViewerIndexStoryHost from "./ViewerIndexStoryHost.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { CONVERSATIONS, storyHref } from "./viewerStoryFixtures";
  import { MANY_CONVERSATIONS } from "./viewerStoryPaging";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const ROW = (id: string) => `[data-vrow-key='${id}']`;
  const noop = () => {};

  const scrollStory = (canvasElement: HTMLElement, edge: "start" | "end") => {
    const scroller = canvasElement.querySelector<HTMLElement>(
      "[data-testid='connect-viewer-story-scroller']",
    );

    scroller?.scrollTo({ top: edge === "end" ? scroller.scrollHeight : 0 });
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Index",
    component: ViewerIndex,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet index(
  conversations: ReadonlyArray<ViewConversationSummary>,
  mode: StoryMode,
  restore: ViewerAnchor | null,
)}
  <ViewerStoryFrame>
    <ViewerIndexStoryHost {conversations} {mode} around={restore?.id ?? null}>
      {#snippet children(query)}
        <ViewerIndex conversations={query} {restore} conversationHref={storyHref} onAnchor={noop} />
      {/snippet}
    </ViewerIndexStoryHost>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Populated with external and member authors"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId("connect-viewer-card")).toHaveLength(3);
    await expect(canvas.getAllByText("Rocicorp · Slack")).toHaveLength(2);
    await expect(canvas.getByText("7 replies")).toBeVisible();
    await expect(canvas.getByText("Resolved")).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "zero-cache stalls after a TTL eviction under load" }),
    ).toBeVisible();
  }}
>
  {@render index(CONVERSATIONS, "seeded", null)}
</Story>

<Story
  asChild
  name="Loading"
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
  }}
>
  {@render index(CONVERSATIONS, "pending", null)}
</Story>

<Story
  asChild
  name="Error"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Couldn't load this shared circle.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
  }}
>
  {@render index(CONVERSATIONS, "failed", null)}
</Story>

<Story
  asChild
  name="Empty"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("connect-viewer-empty")).toHaveTextContent(
      "No conversations yet. New ones show up here as they start.",
    );
  }}
>
  {@render index([], "seeded", null)}
</Story>

<Story
  asChild
  name="Pages older conversations near the bottom"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(ROW("post_many_0"))).not.toBeNull());
    scrollStory(canvasElement, "end");
    await waitFor(() => expect(canvasElement.querySelector(ROW("post_many_12"))).not.toBeNull(), {
      timeout: 5000,
    });
  }}
>
  {@render index(MANY_CONVERSATIONS, "seeded", null)}
</Story>

<Story
  asChild
  name="Restores around a conversation and pages newer ones near the top"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(ROW("post_many_30"))).not.toBeNull(), {
      timeout: 5000,
    });
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-viewer-veil]")).toBeNull(),
    );
    scrollStory(canvasElement, "start");
    await waitFor(() => expect(canvasElement.querySelector(ROW("post_many_23"))).not.toBeNull(), {
      timeout: 5000,
    });
  }}
>
  {@render index(MANY_CONVERSATIONS, "fetched", { id: "post_many_30", offset: 0 })}
</Story>

<Story
  asChild
  name="Restore anchor that is gone falls back to the newest"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(ROW("post_many_0"))).not.toBeNull(), {
      timeout: 5000,
    });
  }}
>
  {@render index(MANY_CONVERSATIONS, "fetched", { id: "post_gone", offset: 0 })}
</Story>

<Story asChild name="Paging on a phone" globals={PHONE_VIEWPORT}>
  {@render index(MANY_CONVERSATIONS, "seeded", null)}
</Story>
