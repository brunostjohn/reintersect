<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { STORY_COMPLETE, STORY_ERRORED, STORY_UNKNOWN } from "$lib/components/zero/storyZero";
  import PostResourcesPlayground from "./PostResourcesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Post resource row",
    parameters: { layout: "fullscreen" },
  });

  const RESOURCE = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1612",
    url: "https://github.com/reintersect/dashboard/pull/1612",
    title: "Keep the replica lag alarm under two minutes",
    state: "open",
  };

  const CALL = {
    provider: "Reintersect" as const,
    externalRef: "reintersect:call:call-1",
    url: "https://app.reintersect.com/circles/product/conversation/post-1/call/call-1/summary",
    title: "Calls rollout",
  };
  const PERSON = {
    provider: "Reintersect" as const,
    externalRef: "reintersect:person:member-grace",
    url: "https://app.reintersect.com/people/member-grace",
    title: "Grace Hopper",
  };
  const CALL_RECORD = {
    status: "ended",
    title: CALL.title,
    startedAt: new Date(2026, 8, 30, 10).getTime(),
    durationSeconds: 3120,
    summary: {
      headline: "Connect walkthrough, onboarding design, migration debugging, and demo planning",
    },
  };
</script>

<Story name="Populated">
  <PostResourcesPlayground linked={[RESOURCE]} canManage />
</Story>

<Story name="Unsynced">
  <PostResourcesPlayground linked={[{ ...RESOURCE, synced: false }]} />
</Story>

<Story name="Empty">
  <PostResourcesPlayground />
</Story>

<Story
  name="Call recap"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(CALL_RECORD.summary.headline)).toBeVisible();
    await expect(canvas.getByText("52m")).toBeVisible();
  }}
>
  <PostResourcesPlayground
    linked={[CALL]}
    referenceResult={() => ({ current: CALL_RECORD, details: STORY_COMPLETE })}
  />
</Story>

<Story name="Call without recap">
  <PostResourcesPlayground
    linked={[CALL]}
    referenceResult={() => ({ current: { ...CALL_RECORD, summary: null }, details: STORY_COMPLETE })}
  />
</Story>

<Story
  name="Call in current tab"
  play={async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole("link");
    await expect(link).not.toHaveAttribute("target");
    await expect(link).toHaveAttribute("href", new URL(CALL.url).pathname);
  }}
>
  <PostResourcesPlayground
    linked={[{ ...CALL, url: new URL(CALL.url).pathname }]}
    referenceResult={() => ({ current: CALL_RECORD, details: STORY_COMPLETE })}
  />
</Story>

<Story name="Call loading">
  <PostResourcesPlayground
    linked={[CALL]}
    referenceResult={() => ({ current: undefined, details: STORY_UNKNOWN })}
  />
</Story>

<Story name="Call error">
  <PostResourcesPlayground
    linked={[CALL]}
    referenceResult={() => ({ current: undefined, details: STORY_ERRORED })}
  />
</Story>

<Story name="Private call">
  <PostResourcesPlayground linked={[CALL]} />
</Story>

<Story
  name="Unavailable person"
  play={async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Person unavailable")).toBeVisible();
  }}
>
  <PostResourcesPlayground linked={[PERSON]} />
</Story>
