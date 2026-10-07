<script module lang="ts">
  import type { JoinInvite } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import JoinActions from "./JoinActions.svelte";
  import JoinPage from "./JoinPage.svelte";
  import {
    STORY_CHAT_ONLY_INVITE,
    STORY_DISCORD_INVITE,
    STORY_DISCORD_LONG_NAMES_INVITE,
    STORY_DISCORD_ONLY_INVITE,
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

  const ACTIONS = '[data-testid^="connect-join-use"], [data-testid^="connect-join-add"]';

  const expectActions = async (canvasElement: HTMLElement, order: ReadonlyArray<string>) => {
    const found = Array.from(canvasElement.querySelectorAll(ACTIONS));
    const signalled = found.filter((action) => action.classList.contains("bg-brand-600"));

    await expect(found.map((action) => action.getAttribute("data-testid"))).toEqual(order);
    await expect(signalled.length).toBeLessThanOrEqual(1);
    return signalled.map((action) => action.getAttribute("data-testid"));
  };
</script>

{#snippet actions(invite: JoinInvite)}
  <JoinActions paths={invite.paths} reintersectHref={STORY_REINTERSECT_HREF} onadd={noop} />
{/snippet}

{#snippet openingSlack(invite: JoinInvite)}
  <JoinActions
    paths={invite.paths}
    reintersectHref={STORY_REINTERSECT_HREF}
    pending="slack"
    onadd={noop}
  />
{/snippet}

{#snippet openingDiscord(invite: JoinInvite)}
  <JoinActions
    paths={invite.paths}
    reintersectHref={STORY_REINTERSECT_HREF}
    pending="discord"
    onadd={noop}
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

<Story
  asChild
  name="Slack only"
  play={async ({ canvasElement }) => {
    const signalled = await expectActions(canvasElement, ["connect-join-add-to-slack"]);

    await expect(signalled).toEqual(["connect-join-add-to-slack"]);
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_SLACK_ONLY_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story
  asChild
  name="Populated"
  play={async ({ canvasElement }) => {
    const signalled = await expectActions(canvasElement, [
      "connect-join-use-reintersect",
      "connect-join-add-to-slack",
    ]);

    await expect(signalled).toEqual(["connect-join-use-reintersect"]);
    await expect(
      within(canvasElement).getByRole("link", { name: m.connect_join_add_to_reintersect() }),
    ).toBeVisible();
  }}
>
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

<Story
  asChild
  name="With Discord"
  play={async ({ canvasElement }) => {
    const signalled = await expectActions(canvasElement, [
      "connect-join-use-reintersect",
      "connect-join-add-to-slack",
      "connect-join-add-to-discord",
    ]);

    await expect(signalled).toEqual(["connect-join-use-reintersect"]);
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_DISCORD_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story
  asChild
  name="With Discord, no Reintersect path"
  play={async ({ canvasElement }) => {
    const signalled = await expectActions(canvasElement, [
      "connect-join-add-to-slack",
      "connect-join-add-to-discord",
    ]);

    await expect(signalled).toEqual([]);
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_CHAT_ONLY_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story
  asChild
  name="Discord only"
  play={async ({ canvasElement }) => {
    const signalled = await expectActions(canvasElement, ["connect-join-add-to-discord"]);

    await expect(signalled).toEqual(["connect-join-add-to-discord"]);
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_DISCORD_ONLY_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="With Discord and long names">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_DISCORD_LONG_NAMES_INVITE} {actions} onretry={noop} />
  </div>
</Story>

<Story asChild name="Opening Discord">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_DISCORD_INVITE} actions={openingDiscord} onretry={noop} />
  </div>
</Story>

<Story asChild name="Discord install declined">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage
      invite={STORY_DISCORD_INVITE}
      notice={m.connect_discord_join_denied()}
      {actions}
      onretry={noop}
    />
  </div>
</Story>

<Story asChild name="Discord not available">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage
      invite={STORY_NORTHWIND_INVITE}
      notice={m.connect_discord_join_unavailable()}
      {actions}
      onretry={noop}
    />
  </div>
</Story>

<Story asChild name="Phone with Discord" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_DISCORD_INVITE} {actions} onretry={noop} />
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
