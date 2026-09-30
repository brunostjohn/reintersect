<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MessageBoardEmptyState from "./MessageBoardEmptyState.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Message board empty state",
    component: MessageBoardEmptyState,
  });
</script>

<Story name="Empty" />
