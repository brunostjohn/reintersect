<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import ResolveConversationDialog from "./ResolveConversationDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Decisions/Resolve conversation",
    component: ResolveConversationDialog,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Optional resolution note">
  <DecisionStoryProvider state="unavailable">
    <ResolveConversationDialog open postId="story-post" teamId="story-team" isUpdate={false} />
  </DecisionStoryProvider>
</Story>
