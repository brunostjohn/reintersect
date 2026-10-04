<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, screen } from "storybook/test";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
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

<Story
  asChild
  name="Stays closed on a read-only connected copy"
  play={async () => {
    await expect(screen.queryByRole("dialog")).toBeNull();
  }}
>
  <DecisionStoryProvider state="unavailable">
    <CircleWritableStoryFrame writable={false}>
      <ResolveConversationDialog open postId="story-post" teamId="story-team" isUpdate={false} />
    </CircleWritableStoryFrame>
  </DecisionStoryProvider>
</Story>
