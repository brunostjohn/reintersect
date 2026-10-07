<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ConnectionsPage from "./ConnectionsPage.svelte";
  import ConnectionsPlayground from "./ConnectionsPlayground.svelte";
  import {
    STORY_HOST_DISCORD,
    STORY_HOST_DISCORD_FORUM,
    STORY_HOST_DISCORD_LAPSED,
    STORY_HOST_DISCORD_LONG_NAME,
    STORY_HOST_DISCORD_PAUSED,
    STORY_HOST_DISCORD_REVOKED,
    STORY_HOST_POPULATED,
    STORY_HOST_REINTERSECT_ONLY,
    STORY_HOST_WAITING,
    STORY_PEER_SIDE,
  } from "./connectSettingsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connections",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Loading">
  <ConnectionsPlayground connection="loading">
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Error">
  <ConnectionsPlayground connection="error">
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Not connected">
  <ConnectionsPlayground connection="empty">
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="New external circle opens the Connect dialog">
  <ConnectionsPlayground connection="empty">
    <ConnectionsPage slug="rocicorp" connectRequested />
  </ConnectionsPlayground>
</Story>

<Story name="Waiting for the other side">
  <ConnectionsPlayground connection={STORY_HOST_WAITING}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story
  name="Populated"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  await expect(await canvas.findByRole("heading", { name: "Read-only link" })).toBeInTheDocument();
  await userEvent.click(canvas.getByRole("button", { name: "Actions for Acme" }));
  await expect(await body.findByRole("menuitem", { name: "Retry deliveries" })).toBeInTheDocument();
  await expect(body.queryByRole("menuitem", { name: "Copy read-only link" })).toBeNull();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
  await userEvent.click(canvas.getByRole("button", { name: "Actions for Rocicorp" }));
  await expect(await body.findByRole("menuitem", { name: "Copy read-only link" })).toBeInTheDocument();
}}
>
  <ConnectionsPlayground connection={STORY_HOST_POPULATED}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story
  name="Discord channel"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByRole("heading", { name: "Read-only link" })).toBeInTheDocument();
  await expect(canvas.getByText("Hooli")).toBeVisible();
  await expect(canvas.getByText(m.connect_settings_description_discord())).toBeVisible();
  await expect(
    canvas.getByRole("button", { name: m.connect_settings_connect_action_discord() }),
  ).toBeVisible();
}}
>
  <ConnectionsPlayground connection={STORY_HOST_DISCORD}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story
  name="Discord forum"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByText("partner-requests forum")).toBeVisible();
  await expect(canvas.getByText(m.connect_settings_read_only_body_discord())).toBeVisible();
}}
>
  <ConnectionsPlayground connection={STORY_HOST_DISCORD_FORUM}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Paused Discord channel">
  <ConnectionsPlayground connection={STORY_HOST_DISCORD_PAUSED}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Discord paused while the subscription lapsed">
  <ConnectionsPlayground connection={STORY_HOST_DISCORD_LAPSED}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Revoked Discord channel">
  <ConnectionsPlayground connection={STORY_HOST_DISCORD_REVOKED}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Long Discord server and forum names">
  <ConnectionsPlayground connection={STORY_HOST_DISCORD_LONG_NAME}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Discord on a phone" globals={phoneViewport}>
  <ConnectionsPlayground connection={STORY_HOST_DISCORD_LONG_NAME}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story
  name="Reintersect peers only"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await canvas.findByRole("list", { name: "Connected workspaces and channels" });
  await expect(canvas.queryByRole("heading", { name: "Read-only link" })).toBeNull();
}}
>
  <ConnectionsPlayground connection={STORY_HOST_REINTERSECT_ONLY}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Populated with failing backend">
  <ConnectionsPlayground connection={STORY_HOST_POPULATED} failing>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Peer side">
  <ConnectionsPlayground connection={STORY_PEER_SIDE}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>

<Story name="Phone" globals={phoneViewport}>
  <ConnectionsPlayground connection={STORY_HOST_POPULATED}>
    <ConnectionsPage slug="rocicorp" />
  </ConnectionsPlayground>
</Story>
