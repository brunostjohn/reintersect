<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ConnectionsPlayground from "./ConnectionsPlayground.svelte";
  import {
    STORY_DISCONNECTED_PEER,
    STORY_DISCORD_FORUM_PEER,
    STORY_DISCORD_LONG_NAME_PEER,
    STORY_DISCORD_PAUSED_PEER,
    STORY_DISCORD_PEER,
    STORY_DISCORD_REVOKED_PEER,
    STORY_REINTERSECT_PEER,
    STORY_SLACK_PEER,
  } from "./connectSettingsStoryFixtures";
  import PeerRow from "./PeerRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connections/Peer row",
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet list(peer: typeof STORY_SLACK_PEER, manageable: boolean)}
  <ConnectionsPlayground>
    <ul class="mx-auto mt-8 max-w-[624px] rounded-xl border border-muted-foreground/20">
      <PeerRow {peer} {manageable} />
    </ul>
  </ConnectionsPlayground>
{/snippet}

<Story name="Slack peer"> {@render list(STORY_SLACK_PEER, true)} </Story>

<Story
  name="Discord peer"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByText("Discord")).toBeVisible();
  await userEvent.click(canvas.getByRole("button", { name: "Actions for Hooli" }));
  const body = within(canvasElement.ownerDocument.body);
  await expect(await body.findByRole("menuitem", { name: "Copy read-only link" })).toBeInTheDocument();
}}
>
  {@render list(STORY_DISCORD_PEER, true)}
</Story>

<Story
  name="Discord forum channel"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByText("partner-requests forum")).toBeVisible();
  await expect(canvas.queryByText("#partner-requests")).toBeNull();
}}
>
  {@render list(STORY_DISCORD_FORUM_PEER, true)}
</Story>

<Story name="Paused Discord peer"> {@render list(STORY_DISCORD_PAUSED_PEER, true)} </Story>

<Story name="Revoked Discord peer"> {@render list(STORY_DISCORD_REVOKED_PEER, true)} </Story>

<Story name="Long Discord server and forum names">
  {@render list(STORY_DISCORD_LONG_NAME_PEER, true)}
</Story>

<Story
  name="Slack and Discord side by side"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByText("#rocicorp-vendor")).toBeVisible();
  await expect(canvas.getByText("#partners")).toBeVisible();
}}
>
  <ConnectionsPlayground>
    <ul
      class="mx-auto mt-8 max-w-[624px] divide-y divide-border/70 rounded-xl border border-muted-foreground/20"
    >
      <PeerRow peer={STORY_SLACK_PEER} manageable />
      <PeerRow peer={STORY_DISCORD_PEER} manageable />
      <PeerRow peer={STORY_DISCORD_FORUM_PEER} manageable />
    </ul>
  </ConnectionsPlayground>
</Story>

<Story name="Paused Reintersect peer"> {@render list(STORY_REINTERSECT_PEER, true)} </Story>

<Story
  name="Reintersect peer menu has no read-only link"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: "Actions for Acme" }));
  const body = within(canvasElement.ownerDocument.body);
  await expect(await body.findByRole("menuitem", { name: "Retry deliveries" })).toBeInTheDocument();
  await expect(body.queryByRole("menuitem", { name: "Copy read-only link" })).toBeNull();
}}
>
  {@render list(STORY_REINTERSECT_PEER, true)}
</Story>

<Story name="Disconnected peer"> {@render list(STORY_DISCONNECTED_PEER, true)} </Story>

<Story name="Read only"> {@render list(STORY_SLACK_PEER, false)} </Story>

<Story
  name="Menu copies the read-only link"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: "Actions for Rocicorp" }));
  const body = within(canvasElement.ownerDocument.body);
  const copy = await body.findByRole("menuitem", { name: "Copy read-only link" });
  await waitFor(() => expect(copy).not.toHaveAttribute("data-disabled"));
}}
>
  {@render list(STORY_SLACK_PEER, true)}
</Story>
