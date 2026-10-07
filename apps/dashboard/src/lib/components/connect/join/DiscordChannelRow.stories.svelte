<script module lang="ts">
  import type { DiscordInstallChannel } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordChannelRow from "./DiscordChannelRow.svelte";
  import {
    STORY_DISCORD_ANNOUNCEMENT,
    STORY_DISCORD_BLOCKED_BY_PERMISSION,
    STORY_DISCORD_CONNECTED_ELSEWHERE,
    STORY_DISCORD_FORUM,
    STORY_DISCORD_LONG_NAME,
    STORY_DISCORD_MEDIA,
    STORY_DISCORD_MISSING_MANY,
    STORY_DISCORD_MODERATED_ONLY_FORUM,
    STORY_DISCORD_OPTIONAL_TAG_FORUM,
    STORY_DISCORD_PRIVATE,
    STORY_DISCORD_TEXT,
    STORY_FORUM_TAGS,
  } from "./discordJoinStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Join/Discord channel row",
    component: DiscordChannelRow,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => {};

  const KINDS: ReadonlyArray<DiscordInstallChannel> = [
    STORY_DISCORD_TEXT,
    STORY_DISCORD_ANNOUNCEMENT,
    STORY_DISCORD_PRIVATE,
    STORY_DISCORD_FORUM,
    STORY_DISCORD_MEDIA,
  ];

  const BLOCKED: ReadonlyArray<DiscordInstallChannel> = [
    ...STORY_DISCORD_BLOCKED_BY_PERMISSION,
    STORY_DISCORD_MISSING_MANY,
    STORY_DISCORD_CONNECTED_ELSEWHERE,
    STORY_DISCORD_MODERATED_ONLY_FORUM,
  ];
</script>

{#snippet rows(channels: ReadonlyArray<DiscordInstallChannel>)}
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <div class="@container/discord-channels divide-y rounded-xl border">
      {#each channels as channel (channel.id)}
        <DiscordChannelRow
          {channel}
          group="story-rows"
          selected={false}
          tagId={undefined}
          onselect={noop}
          ontag={noop}
        />
      {/each}
    </div>
  </div>
{/snippet}

{#snippet one(channel: DiscordInstallChannel, selected: boolean, tagId: string | undefined)}
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <div class="@container/discord-channels divide-y rounded-xl border">
      <DiscordChannelRow
        {channel}
        group="story-row"
        {selected}
        {tagId}
        onselect={noop}
        ontag={noop}
      />
    </div>
  </div>
{/snippet}

<Story asChild name="Every kind"> {@render rows(KINDS)} </Story>

<Story asChild name="Selected text channel">
  {@render one(STORY_DISCORD_TEXT, true, undefined)}
</Story>

<Story asChild name="Forum that requires a tag, selected">
  {@render one(STORY_DISCORD_FORUM, true, undefined)}
</Story>

<Story asChild name="Forum tag picked">
  {@render one(STORY_DISCORD_FORUM, true, STORY_FORUM_TAGS[1]?.id)}
</Story>

<Story asChild name="Forum with an optional tag, selected">
  {@render one(STORY_DISCORD_OPTIONAL_TAG_FORUM, true, undefined)}
</Story>

<Story asChild name="Every blocked reason"> {@render rows(BLOCKED)} </Story>

<Story asChild name="Connected elsewhere">
  {@render one(STORY_DISCORD_CONNECTED_ELSEWHERE, false, undefined)}
</Story>

<Story asChild name="Long name"> {@render one(STORY_DISCORD_LONG_NAME, false, undefined)} </Story>

<Story asChild name="Phone, every blocked reason" globals={phoneViewport}>
  {@render rows(BLOCKED)}
</Story>

<Story asChild name="Phone, forum tag select" globals={phoneViewport}>
  {@render one(STORY_DISCORD_FORUM, true, STORY_FORUM_TAGS[0]?.id)}
</Story>
