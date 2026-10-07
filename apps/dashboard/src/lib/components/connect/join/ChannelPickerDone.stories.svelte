<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChannelPickerDone from "./ChannelPickerDone.svelte";
  import { STORY_DISCORD_CHOSEN, STORY_DISCORD_CHOSEN_FORUM } from "./discordJoinStoryFixtures";
  import { STORY_CHOSEN } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Join/Channel connected",
    component: ChannelPickerDone,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story asChild name="Populated">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone chosen={STORY_CHOSEN} place={{ provider: "slack" }} />
  </div>
</Story>

<Story asChild name="Long channel name">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={{ ...STORY_CHOSEN, channelName: "eng-sync-and-incident-follow-ups-with-rocicorp" }}
      place={{ provider: "slack" }}
    />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone chosen={STORY_CHOSEN} place={{ provider: "slack" }} />
  </div>
</Story>

<Story asChild name="Discord text channel">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={STORY_DISCORD_CHOSEN}
      place={{ provider: "discord", kind: "text" }}
    />
  </div>
</Story>

<Story asChild name="Discord announcement channel">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={{ ...STORY_DISCORD_CHOSEN, channelName: "releases" }}
      place={{ provider: "discord", kind: "announcement" }}
    />
  </div>
</Story>

<Story asChild name="Discord forum">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={STORY_DISCORD_CHOSEN_FORUM}
      place={{ provider: "discord", kind: "forum" }}
    />
  </div>
</Story>

<Story asChild name="Discord media channel">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={{ ...STORY_DISCORD_CHOSEN, channelName: "screenshots" }}
      place={{ provider: "discord", kind: "media" }}
    />
  </div>
</Story>

<Story asChild name="Discord long forum name">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={{
        ...STORY_DISCORD_CHOSEN,
        channelName: "Questions about the integration, the API and everything in between",
      }}
      place={{ provider: "discord", kind: "forum" }}
    />
  </div>
</Story>

<Story asChild name="Phone, Discord forum" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={STORY_DISCORD_CHOSEN_FORUM}
      place={{ provider: "discord", kind: "forum" }}
    />
  </div>
</Story>
