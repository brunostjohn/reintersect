<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatReactions from "./ChatReactions.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { reaction, STORY_PEOPLE } from "./chatStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Reactions",
    component: ChatReactions,
    parameters: { layout: "fullscreen" },
  });

  const { ADA, KAI, MIRA, THEO } = STORY_PEOPLE;

  const FEW = [reaction({ emoji: "👍", by: [KAI, THEO] }), reaction({ emoji: "🙏", by: [MIRA] })];

  const MANY = [
    ...FEW,
    reaction({ emoji: "🎉", by: [ADA, KAI, MIRA, THEO] }),
    reaction({ emoji: "🔥", by: [THEO] }),
    reaction({ emoji: "😂", by: [KAI, ADA] }),
    reaction({ emoji: "👀", by: [MIRA] }),
    reaction({ emoji: "🚀", by: [ADA] }),
    reaction({ emoji: "✅", by: [KAI] }),
  ];

  const noop = () => undefined;
</script>

{#snippet reactions(theme: "dark" | "light", width: "column" | "narrow")}
  <ChatStoryProvider {theme} {width} class="gap-4 px-4">
    <ChatReactions groups={FEW} onReact={noop} onUnreact={noop} />
    <ChatReactions groups={MANY} onReact={noop} onUnreact={noop} />
    <ChatReactions groups={[]} onReact={noop} onUnreact={noop} />
  </ChatStoryProvider>
{/snippet}

<Story asChild name="Few, many and none, dark">{@render reactions("dark", "column")}</Story>

<Story asChild name="Few, many and none, light">{@render reactions("light", "column")}</Story>

<Story asChild name="Wrapping in a narrow container">{@render reactions("dark", "narrow")}</Story>
