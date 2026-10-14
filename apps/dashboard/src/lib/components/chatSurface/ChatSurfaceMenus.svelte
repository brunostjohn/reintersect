<script module lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import type { ChatSurface } from "./types";
  import MessageShareMenuItem from "$lib/components/publicLinks/MessageShareMenuItem.svelte";
  import ChatExtraMenuItems from "./ChatExtraMenuItems.svelte";

  export { chatExtraMenuItems };
</script>

{#snippet chatExtraMenuItems(row: ChatMessageRow, surface: ChatSurface)}
  <ChatExtraMenuItems {row} {surface} />

  {#if surface.kind === "circle"}
    <MessageShareMenuItem {row} />
  {/if}
{/snippet}
