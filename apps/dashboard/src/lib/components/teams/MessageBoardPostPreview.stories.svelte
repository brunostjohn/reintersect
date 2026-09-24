<script module lang="ts">
  import type { CirclePost } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import MessageBoardPostPreviewPlayground from "./MessageBoardPostPreviewPlayground.svelte";
  import {
    POST,
    POST_EVENT_ID,
    PREVIOUS_VISIT_ID,
    REPLY_EVENT_ID,
  } from "./messageBoardPostPreviewFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Post preview",
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet preview(lastLookActivityId: string | null | undefined, post: CirclePost = POST)}
  <MessageBoardPostPreviewPlayground {post} {lastLookActivityId} />
{/snippet}

<Story
  name="Loading visit baseline"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).queryByText("New post")).not.toBeInTheDocument();
}}
>
  {@render preview(undefined)}
</Story>

<Story
  name="New post since previous visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New post")).toBeInTheDocument();
}}
>
  {@render preview(PREVIOUS_VISIT_ID)}
</Story>

<Story
  name="Already seen on previous visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).queryByText("New post")).not.toBeInTheDocument();
}}
>
  {@render preview(POST_EVENT_ID)}
</Story>

<Story
  name="First visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New post")).toBeInTheDocument();
}}
>
  {@render preview(null)}
</Story>

<Story
  name="New activity since previous visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New activity")).toBeInTheDocument();
}}
>
  {@render preview(POST_EVENT_ID, { ...POST, activity: POST.activity?.map((activity) => ({ ...activity, id: REPLY_EVENT_ID })) })}
</Story>

<Story name="Empty activity"> {@render preview(null, { ...POST, activity: [] })} </Story>

<Story name="Membership unavailable, baseline withheld"> {@render preview(undefined)} </Story>
