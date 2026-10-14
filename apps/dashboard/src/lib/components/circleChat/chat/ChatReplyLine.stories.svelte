<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { TRAY_PAIR } from "$lib/components/circleChat/tray/trayStoryFixtures";
  import ChatReplyLine from "./ChatReplyLine.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { KAI_ASKS, message, replyTarget, STORY_PEOPLE } from "./chatStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Reply line",
    component: ChatReplyLine,
    parameters: { layout: "fullscreen" },
  });

  const PHOTOS_ONLY = message({
    id: "mira-photos",
    author: STORY_PEOPLE.MIRA,
    minutes: 30,
    attachments: TRAY_PAIR,
  });

  const LONG = message({
    id: "ada-long",
    author: STORY_PEOPLE.ADA,
    minutes: 20,
    text: [
      "discount on the pricing page, first 50 teams, 15 after. and we keep the annual option for sales calls only, nobody self-serves annual anyway",
    ],
  });

  const TARGETS = [
    replyTarget(KAI_ASKS),
    replyTarget(LONG),
    replyTarget(PHOTOS_ONLY),
    { kind: "unavailable", messageId: "deleted" } as const,
  ];
</script>

{#snippet lines(theme: "dark" | "light", width: "column" | "narrow")}
  <ChatStoryProvider {theme} {width}>
    {#each TARGETS as target (target.messageId)}
      <div class="px-4">
        <ChatReplyLine {target} />
        <p class="pl-11 text-sm leading-6">yes, to "Reintersect team". was that bad?</p>
      </div>
    {/each}
  </ChatStoryProvider>
{/snippet}

<Story asChild name="Message, long, attachments only and deleted, dark"
  >{@render lines("dark", "column")}</Story
>

<Story asChild name="Message, long, attachments only and deleted, light"
  >{@render lines("light", "column")}</Story
>

<Story asChild name="Narrow container">{@render lines("dark", "narrow")}</Story>
