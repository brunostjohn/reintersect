<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackArchiveEntry from "./SlackArchiveEntry.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Entry",
    component: SlackArchiveEntry,
  });
</script>

<script lang="ts">
  const channelsOf = (names: ReadonlyArray<string>, messages: number) =>
    names.map((name, index) => ({ id: `channel-${index}`, name, messagesImported: messages }));
</script>

<Story asChild name="Sidebar one channel">
  <div class="w-[260px]">
    <SlackArchiveEntry
      slug="engineering"
      channels={channelsOf(["ext-reintersect"], 50)}
      placement="sidebar"
    />
  </div>
</Story>

<Story asChild name="Sidebar merged channels">
  <div class="w-[260px]">
    <SlackArchiveEntry
      slug="engineering"
      channels={channelsOf(["eng", "incident-2024-03", "eng-standup", "deploys"], 412)}
      placement="sidebar"
    />
  </div>
</Story>

<Story asChild name="Inline one message">
  <SlackArchiveEntry slug="engineering" channels={channelsOf(["eng"], 1)} placement="inline" />
</Story>

<Story asChild name="Inline merged channels">
  <SlackArchiveEntry
    slug="engineering"
    channels={channelsOf(["eng", "incident-2024-03", "eng-standup"], 5210)}
    placement="inline"
  />
</Story>

<Story asChild name="Inline phone width">
  <div class="flex w-[343px] flex-col">
    <SlackArchiveEntry
      slug="engineering"
      channels={channelsOf(["eng", "incident-2024-03", "eng-standup"], 5210)}
      placement="inline"
    />
  </div>
</Story>

<Story asChild name="Empty">
  <SlackArchiveEntry slug="engineering" channels={[]} placement="sidebar" />
</Story>
