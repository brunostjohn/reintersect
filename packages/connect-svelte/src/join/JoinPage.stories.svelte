<script module lang="ts">
  import type { JoinInvite } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import JoinActions from "./JoinActions.svelte";
  import JoinPage from "./JoinPage.svelte";
  import {
    STORY_INVITE,
    STORY_LONG_NAMES_INVITE,
    STORY_NO_INVITER_INVITE,
    STORY_NORTHWIND_INVITE,
    STORY_REINTERSECT_HREF,
    STORY_SLACK_ONLY_INVITE,
  } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Connect/Join/Join page",
    component: JoinPage,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => {};
</script>

{#snippet actions(invite: JoinInvite)}
  <JoinActions paths={invite.paths} reintersectHref={STORY_REINTERSECT_HREF} onaddtoslack={noop} />
{/snippet}

{#snippet openingSlack(invite: JoinInvite)}
  <JoinActions
    paths={invite.paths}
    reintersectHref={STORY_REINTERSECT_HREF}
    slackPending
    onaddtoslack={noop}
  />
{/snippet}

<Story asChild name="Loading">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={undefined} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Error">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={undefined} loadFailed {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Slack only">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_SLACK_ONLY_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Populated">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_NORTHWIND_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Workspace named Reintersect">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Long names">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_LONG_NAMES_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="No inviter">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_NO_INVITER_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Opening Slack">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_INVITE} actions={openingSlack} onretry={noop} />
  </div>
</Story>

<Story asChild name="Slack install declined">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage
      invite={STORY_INVITE}
      notice={m.connect_join_slack_denied()}
      {actions}
      onretry={noop}
    />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Phone with long names" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_LONG_NAMES_INVITE} {actions} onretry={noop} />
  </div>
</Story>
