<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import UpdateDecisionDialog from "./UpdateDecisionDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Decisions/Update decision",
    component: UpdateDecisionDialog,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Update with an optional note">
  <DecisionStoryProvider state="unavailable">
    <UpdateDecisionDialog open onConfirm={() => true} />
  </DecisionStoryProvider>
</Story>

<Story asChild name="Retry a failed attempt">
  <DecisionStoryProvider state="unavailable">
    <UpdateDecisionDialog open intent="retry" onConfirm={() => false} />
  </DecisionStoryProvider>
</Story>

<Story asChild name="Another attempt is in progress">
  <DecisionStoryProvider state="unavailable">
    <UpdateDecisionDialog open intent="reply_and_resolve" blocked onConfirm={() => false} />
  </DecisionStoryProvider>
</Story>
