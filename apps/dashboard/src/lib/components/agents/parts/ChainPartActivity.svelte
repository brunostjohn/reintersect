<script lang="ts">
  import type { ChainPart } from "$lib/components/agents/parts/types";
  import {
    getAddTodoActivity,
    getMarkTodoDoneActivity,
    getMultiChoiceActivity,
    getSearchToolsActivity,
    getTodoActivity,
    getUpdateTodoStatusActivity,
    getWorkbenchActivity,
  } from "$lib/components/agents/parts/activity";
  import {
    getFindInAssetActivity,
    getRenderAssetPageActivity,
    getViewAssetActivity,
  } from "$lib/components/agents/parts/assetActivity";
  import CreateConnectionActivity from "$lib/components/agents/parts/CreateConnectionActivity.svelte";
  import {
    getListEmojisActivity,
    getLookupEmojiActivity,
  } from "$lib/components/agents/parts/emojiActivity";
  import {
    getFindInLinkActivity,
    getViewLinkActivity,
  } from "$lib/components/agents/parts/linkActivity";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";

  interface Props {
    part: ChainPart;
    shimmer: boolean;
  }

  const { part, shimmer }: Props = $props();

  const activity = $derived.by(() => {
    switch (part.type) {
      case "tool-multiChoice":
        return getMultiChoiceActivity(part);
      case "tool-SetTodos":
      case "tool-TodoWrite":
        return getTodoActivity(part);
      case "tool-AddTodo":
        return getAddTodoActivity(part);
      case "tool-MarkTodoDone":
        return getMarkTodoDoneActivity(part);
      case "tool-UpdateTodoStatus":
        return getUpdateTodoStatusActivity(part);
      case "tool-SearchConnectorTools":
        return getSearchToolsActivity(part);
      case "tool-ConnectorWorkbench":
        return getWorkbenchActivity(part);
      case "tool-ViewAsset":
        return getViewAssetActivity(part);
      case "tool-FindInAsset":
        return getFindInAssetActivity(part);
      case "tool-RenderAssetPage":
        return getRenderAssetPageActivity(part);
      case "tool-ViewLink":
        return getViewLinkActivity(part);
      case "tool-FindInLink":
        return getFindInLinkActivity(part);
      case "tool-LookupEmoji":
        return getLookupEmojiActivity(part);
      case "tool-ListEmojis":
        return getListEmojisActivity(part);
      default:
        return;
    }
  });
</script>

{#if part.type === "tool-createConnection"}
  <CreateConnectionActivity {part} {shimmer} />
{:else if activity}
  <PartActivity {activity} {shimmer} />
{/if}
