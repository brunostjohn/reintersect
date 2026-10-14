<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { KAI_ASKS, message, STORY_PEOPLE } from "./chatStoryFixtures";
  import DeleteChatMessageDialog from "./DeleteChatMessageDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Delete message dialog",
    component: DeleteChatMessageDialog,
    parameters: { layout: "fullscreen" },
  });

  const OWN = message({
    id: "theo-own",
    author: STORY_PEOPLE.THEO,
    minutes: 3,
    text: ["I can roll it back tonight if it's the culprit"],
  });
</script>

<Story asChild name="Your own message">
  <ChatStoryProvider theme="dark"><DeleteChatMessageDialog open row={OWN} /></ChatStoryProvider>
</Story>

<Story asChild name="Someone else's message, as an admin">
  <ChatStoryProvider theme="dark"
    ><DeleteChatMessageDialog open row={KAI_ASKS} /></ChatStoryProvider
  >
</Story>
