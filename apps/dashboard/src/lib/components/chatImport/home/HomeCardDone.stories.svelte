<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HomeCardDone from "./HomeCardDone.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Home card done",
    component: HomeCardDone,
  });

  const CIRCLES = [
    { id: "team-general", slug: "general", name: "General", emoji: "👋" },
    { id: "team-eng", slug: "engineering", name: "Engineering", emoji: "🛠️" },
    { id: "team-design", slug: "design", name: "Design", emoji: "🎨" },
  ];
</script>

<Story asChild name="Populated">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="With folded channels">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 3,
        memories: 214,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="With memories">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 214,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Memory still running">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 96,
        remembering: { done: 40, planned: 180 },
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Memory still running at phone width">
  <div class="w-[343px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 96,
        remembering: { done: 40, planned: 180 },
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Memory still queued">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: { done: 0, planned: 0 },
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Memory done">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 312,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="With custom emoji">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 120,
        customEmojiSkipped: 3,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="With direct messages">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 1530,
        dmConversations: 24,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Direct messages only">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 0,
        conversations: 0,
        files: 0,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 40,
        dmConversations: 3,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 90,
      }}
      circles={[]}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Custom emoji only">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 0,
        conversations: 0,
        files: 0,
        customEmoji: 13,
        customEmojiSkipped: 2,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 90,
      }}
      circles={[]}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Nothing imported">
  <div class="w-[343px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 0,
        conversations: 0,
        files: 0,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 30,
      }}
      circles={[]}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Discord">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done",
        provider: "discord",
        historySource: "server",
        messages: 6420,
        conversations: 214,
        files: 1830,
        customEmoji: 24,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 1,
        memories: 96,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Discord, nothing in the window">
  <div class="w-[343px]">
    <HomeCardDone
      view={{
        kind: "done",
        provider: "discord",
        historySource: "server",
        messages: 0,
        conversations: 0,
        files: 0,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 30,
      }}
      circles={[]}
      passportEligible={false}
    />
  </div>
</Story>

<Story asChild name="Passport ready">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 1530,
        dmConversations: 24,
        channelsFolded: 0,
        memories: 214,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible
    />
  </div>
</Story>

<Story asChild name="Passport ready at phone width">
  <div class="w-[343px]">
    <HomeCardDone
      view={{
        kind: "done", provider: "slack", historySource: "export",
        messages: 1204,
        conversations: 88,
        files: 412,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 214,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible
    />
  </div>
</Story>

<Story asChild name="Discord, passport ready">
  <div class="w-[560px]">
    <HomeCardDone
      view={{
        kind: "done",
        provider: "discord",
        historySource: "server",
        messages: 6420,
        conversations: 214,
        files: 1830,
        customEmoji: 24,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 1,
        memories: 96,
        remembering: null,
        windowDays: 90,
      }}
      circles={CIRCLES}
      passportEligible
    />
  </div>
</Story>
