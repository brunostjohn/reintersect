<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import BoardAppInvocationsStoryHost from "./BoardAppInvocationsStoryHost.svelte";
  import {
    boardPostDeferred,
    boardReplyAnswer,
    boardReplyFailed,
    boardReplyNotice,
  } from "./invocationStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Apps/Board invocations",
    component: BoardAppInvocationsStoryHost,
  });

  const REPLY = { kind: "reply", id: "reply-story" } as const;

  const POST = { kind: "post", id: "post-story" } as const;

  const REPLY_BODY = "Checkout is failing for EU cards since the 14:00 deploy.";
</script>

<Story
  name="Private answer under a reply"
  args={{
    view: { current: [boardReplyAnswer, boardReplyNotice], details: COMPLETE },
    target: REPLY,
    body: REPLY_BODY,
  }}
/>

<Story
  name="Working on it under a post"
  args={{
    view: { current: [boardPostDeferred], details: COMPLETE },
    target: POST,
    body: "Rollout plan for the EU payments fix",
  }}
/>

<Story
  name="Notice under a reply"
  args={{
    view: { current: [boardReplyNotice], details: COMPLETE },
    target: REPLY,
    body: REPLY_BODY,
  }}
/>

<Story
  name="Failure under a reply"
  args={{
    view: { current: [boardReplyFailed], details: COMPLETE },
    target: REPLY,
    body: REPLY_BODY,
  }}
/>

<Story
  name="Loading"
  args={{ view: { current: undefined, details: UNKNOWN }, target: REPLY, body: REPLY_BODY }}
/>

<Story
  name="Sync error"
  args={{ view: { current: undefined, details: ERRORED }, target: REPLY, body: REPLY_BODY }}
/>

<Story
  name="Nothing open"
  args={{ view: { current: [], details: COMPLETE }, target: REPLY, body: REPLY_BODY }}
/>
