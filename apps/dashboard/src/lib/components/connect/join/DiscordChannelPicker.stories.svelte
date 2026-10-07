<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import DiscordChannelPicker from "./DiscordChannelPicker.svelte";
  import {
    STORY_DISCORD_CATEGORIES,
    STORY_DISCORD_CONTEXT,
    STORY_DISCORD_EVERY_BLOCK,
    STORY_DISCORD_INSTALLATION,
    STORY_DISCORD_LARGE_SERVER,
    STORY_DISCORD_LONG_INSTALLATION,
    STORY_DISCORD_LONG_NAMES,
    STORY_DISCORD_ONE_CHANNEL,
  } from "./discordJoinStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Join/Discord channel picker",
    component: DiscordChannelPicker,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => {};

  const confirmButton = (canvasElement: HTMLElement) =>
    within(canvasElement).getByRole("button", { name: m.connect_join_picker_confirm() });

  const pickSupportForum = async (canvasElement: HTMLElement) => {
    await userEvent.click(within(canvasElement).getByRole("radio", { name: /Support/ }));
  };
</script>

<Story asChild name="Loading">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={undefined}
      categories={undefined}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Error">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={undefined}
      categories={undefined}
      loadError={m.connect_join_picker_load_failed()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Bot removed from the server">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={undefined}
      categories={undefined}
      loadError={m.connect_discord_join_revoked()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Empty">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={[]}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Populated">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="One channel">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_ONE_CHANNEL}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="300 channels in 12 categories" exportName="ThreeHundredChannelsIn12Categories">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_LARGE_SERVER}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Long names">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_LONG_INSTALLATION}
      categories={STORY_DISCORD_LONG_NAMES}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Every blocked reason">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_EVERY_BLOCK}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story
  asChild
  name="Forum that requires a tag"
  play={async ({ canvasElement }) => {
    await pickSupportForum(canvasElement);
    await expect(confirmButton(canvasElement)).toBeDisabled();
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story
  asChild
  name="Forum tag picked"
  play={async ({ canvasElement }) => {
    await pickSupportForum(canvasElement);
    await userEvent.click(within(canvasElement).getByRole("radio", { name: "Bug report" }));
    await expect(confirmButton(canvasElement)).toBeEnabled();
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Refreshing">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      refreshing
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Refresh failed">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      refreshError={m.connect_discord_picker_refresh_failed()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Connecting">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      choosing
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Channel became unavailable">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      chooseError={m.connect_discord_join_channel_not_found()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Channel missing permissions on connect">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      chooseError={m.connect_discord_join_channel_missing_permissions()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Too many webhooks">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      chooseError={m.connect_discord_join_channel_webhook_limit()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Already connected">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      chooseError={m.connect_discord_join_already_connected()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story
  asChild
  name="Phone, forum tag select"
  globals={phoneViewport}
  play={async ({ canvasElement }) => {
    await pickSupportForum(canvasElement);
  }}
>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <DiscordChannelPicker
      installation={STORY_DISCORD_INSTALLATION}
      categories={STORY_DISCORD_CATEGORIES}
      context={STORY_DISCORD_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>
