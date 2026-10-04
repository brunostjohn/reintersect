<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatArchiveEntry from "./ChatArchiveEntry.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Entry",
    component: ChatArchiveEntry,
  });
</script>

<script lang="ts">
  const channelsOf = (names: ReadonlyArray<string>, messages: number) =>
    names.map((name, index) => ({ id: `channel-${index}`, name, messagesImported: messages }));
</script>

<Story asChild name="Sidebar one channel">
  <div class="w-[260px]">
    <ChatArchiveEntry
      slug="engineering"
      provider="slack"
      channels={channelsOf(["ext-reintersect"], 50)}
      placement="sidebar"
    />
  </div>
</Story>

<Story asChild name="Sidebar merged channels">
  <div class="w-[260px]">
    <ChatArchiveEntry
      slug="engineering"
      provider="slack"
      channels={channelsOf(["eng", "incident-2024-03", "eng-standup", "deploys"], 412)}
      placement="sidebar"
    />
  </div>
</Story>

<Story asChild name="Sidebar Discord">
  <div class="w-[260px]">
    <ChatArchiveEntry
      slug="engineering"
      provider="discord"
      channels={channelsOf(["general", "help-forum", "patch-notes"], 1380)}
      placement="sidebar"
    />
  </div>
</Story>

<Story asChild name="Inline one message">
  <ChatArchiveEntry
    slug="engineering"
    provider="slack"
    channels={channelsOf(["eng"], 1)}
    placement="inline"
  />
</Story>

<Story asChild name="Inline merged channels">
  <ChatArchiveEntry
    slug="engineering"
    provider="slack"
    channels={channelsOf(["eng", "incident-2024-03", "eng-standup"], 5210)}
    placement="inline"
  />
</Story>

<Story asChild name="Inline Discord">
  <ChatArchiveEntry
    slug="engineering"
    provider="discord"
    channels={channelsOf(["general", "help-forum"], 1380)}
    placement="inline"
  />
</Story>

<Story asChild name="Inline phone width">
  <div class="flex w-[343px] flex-col">
    <ChatArchiveEntry
      slug="engineering"
      provider="slack"
      channels={channelsOf(["eng", "incident-2024-03", "eng-standup"], 5210)}
      placement="inline"
    />
  </div>
</Story>

<Story asChild name="Empty">
  <ChatArchiveEntry slug="engineering" provider="slack" channels={[]} placement="sidebar" />
</Story>
