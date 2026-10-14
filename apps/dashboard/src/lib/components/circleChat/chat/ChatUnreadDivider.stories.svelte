<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { ConversationLabelLine } from "$lib/components/circleChat/primitives";
  import { LABELS } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
  import ChatDaySeparator from "./ChatDaySeparator.svelte";
  import ChatRowsPlayground from "./ChatRowsPlayground.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import ChatUnreadDivider from "./ChatUnreadDivider.svelte";
  import { CHAT_STORY_NOW } from "./chatStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Unread divider",
    component: ChatUnreadDivider,
    parameters: { layout: "fullscreen" },
  });

  const stay = (event: MouseEvent) => event.preventDefault();
</script>

{#snippet together(theme: "dark" | "light")}
  <ChatStoryProvider {theme}>
    <div class="flex flex-col" data-chat-dividers="">
      <ChatDaySeparator at={CHAT_STORY_NOW - 3_600_000} now={CHAT_STORY_NOW} />
      <ChatUnreadDivider />
      <ConversationLabelLine label={LABELS.discussing} onopen={stay} />
      <ConversationLabelLine label={LABELS.waiting} variant="quiet" onopen={stay} />
    </div>
  </ChatStoryProvider>
{/snippet}

<Story asChild name="On its own, dark">
  <ChatStoryProvider theme="dark"><ChatUnreadDivider /></ChatStoryProvider>
</Story>

<Story asChild name="On its own, light">
  <ChatStoryProvider theme="light"><ChatUnreadDivider /></ChatStoryProvider>
</Story>

<Story asChild name="Day, New and conversation lines together, dark">
  {@render together("dark")}
</Story>

<Story asChild name="Day, New and conversation lines together, light">
  {@render together("light")}
</Story>

<Story asChild name="Between messages, dark">
  <ChatRowsPlayground scenario="unread" theme="dark" />
</Story>
