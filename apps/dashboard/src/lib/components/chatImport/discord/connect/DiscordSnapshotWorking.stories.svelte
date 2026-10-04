<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_SERVER } from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
  import DiscordSnapshotWorking from "./DiscordSnapshotWorking.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Snapshot working",
    component: DiscordSnapshotWorking,
  });

  const UNKNOWN_SERVER = { organizationId: null, name: null, iconUrl: null };
</script>

<Story asChild name="Starting">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={UNKNOWN_SERVER}
      channelCount={0}
      forumCount={0}
      personCount={0}
      proposalStatus="idle"
    />
  </div>
</Story>

<Story asChild name="Server known">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={STORY_SERVER}
      channelCount={0}
      forumCount={0}
      personCount={0}
      proposalStatus="idle"
    />
  </div>
</Story>

<Story asChild name="Channels without forums">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={STORY_SERVER}
      channelCount={9}
      forumCount={0}
      personCount={0}
      proposalStatus="idle"
    />
  </div>
</Story>

<Story asChild name="Channels and forums">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={STORY_SERVER}
      channelCount={10}
      forumCount={3}
      personCount={0}
      proposalStatus="idle"
    />
  </div>
</Story>

<Story asChild name="People in">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={STORY_SERVER}
      channelCount={10}
      forumCount={3}
      personCount={214}
      proposalStatus="idle"
    />
  </div>
</Story>

<Story asChild name="Grouping circles">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={STORY_SERVER}
      channelCount={10}
      forumCount={3}
      personCount={214}
      proposalStatus="running"
    />
  </div>
</Story>

<Story asChild name="Circles ready">
  <div class="w-[560px]">
    <DiscordSnapshotWorking
      server={STORY_SERVER}
      channelCount={10}
      forumCount={3}
      personCount={214}
      proposalStatus="completed"
    />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <DiscordSnapshotWorking
      server={{ ...STORY_SERVER, name: "Lumen Labs Community and Friends Server", iconUrl: null }}
      channelCount={1}
      forumCount={1}
      personCount={0}
      proposalStatus="idle"
    />
  </div>
</Story>
