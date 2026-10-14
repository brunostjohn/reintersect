<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatDaySeparator from "./ChatDaySeparator.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { CHAT_STORY_NOW } from "./chatStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Day separator",
    component: ChatDaySeparator,
    parameters: { layout: "fullscreen" },
  });

  const DAY = 86_400_000;

  const DAYS = [
    { name: "today", at: CHAT_STORY_NOW - 3_600_000 },
    { name: "yesterday", at: CHAT_STORY_NOW - DAY },
    { name: "this year", at: CHAT_STORY_NOW - 4 * DAY },
    { name: "last year", at: new Date(2025, 11, 18, 10).getTime() },
  ];
</script>

{#snippet days(theme: "dark" | "light")}
  <ChatStoryProvider {theme}>
    {#each DAYS as day (day.name)}
      <ChatDaySeparator at={day.at} now={CHAT_STORY_NOW} />
    {/each}
  </ChatStoryProvider>
{/snippet}

<Story asChild name="Today, yesterday, this year, last year, dark">{@render days("dark")}</Story>

<Story asChild name="Today, yesterday, this year, last year, light">{@render days("light")}</Story>
