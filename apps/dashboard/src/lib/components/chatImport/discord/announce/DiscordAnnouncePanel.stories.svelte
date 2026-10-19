<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import DiscordAnnouncePanel from "./DiscordAnnouncePanel.svelte";
  import DiscordAnnounceStoryHarness from "./DiscordAnnounceStoryHarness.svelte";
  import {
    SEED_CHANNEL_GONE,
    SEED_FAILED,
    SEED_MISSING_ACCESS,
    SEED_SENDING,
    SEED_SENT,
    SEED_SKIPPING,
    STORY_DISCORD_CHANNELS,
    STORY_DISCORD_LONG_TEXT,
    STORY_DISCORD_SENT_ROW,
    storyDiscordRow,
  } from "./discordAnnounceStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Announce panel",
    component: DiscordAnnouncePanel,
  });

  const ROW = storyDiscordRow();

  const SKIPPED_ROW = storyDiscordRow({ wizardStep: "extras" });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story asChild name="Default">
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} />
</Story>

<Story
  asChild
  name="Edited long text"
  play={async ({ canvasElement }) => {
    const message = within(canvasElement).getByRole("textbox", { name: "Message" });

    await userEvent.clear(message);
    await userEvent.click(message);
    await userEvent.paste(STORY_DISCORD_LONG_TEXT);
  }}
>
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} />
</Story>

<Story
  asChild
  name="Channel menu open"
  play={async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Channel" }));
    await within(document.body).findByRole("listbox");
  }}
>
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} />
</Story>

<Story asChild name="Sending">
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} seed={SEED_SENDING} />
</Story>

<Story asChild name="Sent">
  <DiscordAnnounceStoryHarness
    row={STORY_DISCORD_SENT_ROW}
    channels={STORY_DISCORD_CHANNELS}
    seed={SEED_SENT}
  />
</Story>

<Story asChild name="Sent, waiting for synchronization">
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} seed={SEED_SENT} />
</Story>

<Story asChild name="Missing access">
  <DiscordAnnounceStoryHarness
    row={ROW}
    channels={STORY_DISCORD_CHANNELS}
    seed={SEED_MISSING_ACCESS}
    response="missingAccess"
  />
</Story>

<Story asChild name="Channel gone">
  <DiscordAnnounceStoryHarness
    row={ROW}
    channels={STORY_DISCORD_CHANNELS}
    seed={SEED_CHANNEL_GONE}
  />
</Story>

<Story asChild name="Failure">
  <DiscordAnnounceStoryHarness
    row={ROW}
    channels={STORY_DISCORD_CHANNELS}
    seed={SEED_FAILED}
    response="failed"
  />
</Story>

<Story asChild name="Skipping">
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} seed={SEED_SKIPPING} />
</Story>

<Story asChild name="Reviewing, posted">
  <DiscordAnnounceStoryHarness
    row={STORY_DISCORD_SENT_ROW}
    channels={STORY_DISCORD_CHANNELS}
    reviewing
  />
</Story>

<Story asChild name="Reviewing, skipped">
  <DiscordAnnounceStoryHarness row={SKIPPED_ROW} channels={STORY_DISCORD_CHANNELS} reviewing />
</Story>

<Story asChild name="No eligible channels">
  <DiscordAnnounceStoryHarness row={ROW} />
</Story>

<Story asChild name="Loading channels">
  <DiscordAnnounceStoryHarness row={ROW} channelsState="loading" />
</Story>

<Story asChild name="Channels failed to load">
  <DiscordAnnounceStoryHarness row={ROW} channelsState="error" />
</Story>

<Story asChild name="Workspace without a name">
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} workspaceName={null} />
</Story>

<Story asChild name="Phone" globals={PHONE}>
  <DiscordAnnounceStoryHarness row={ROW} channels={STORY_DISCORD_CHANNELS} />
</Story>

<Story asChild name="Phone, missing access" globals={PHONE}>
  <DiscordAnnounceStoryHarness
    row={ROW}
    channels={STORY_DISCORD_CHANNELS}
    seed={SEED_MISSING_ACCESS}
  />
</Story>
