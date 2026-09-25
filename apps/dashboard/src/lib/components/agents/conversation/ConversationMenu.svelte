<script lang="ts">
  import type { useInlineEdit } from "$lib/components/agents/hooks";
  import type { ConversationCore } from "./conversationCore.svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import ConversationMenuDropdown from "./ConversationMenuDropdown.svelte";

  interface Props {
    core: ConversationCore;
    rename: ReturnType<typeof useInlineEdit>;
    withShare?: boolean;
    class?: string;
  }

  const { core, rename, withShare = false, class: className }: Props = $props();

  const triggerClass = $derived(
    cn(
      "size-8 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
      className,
    ),
  );
</script>

{#if core.convo.current !== undefined}
  <ConversationMenuDropdown
    conversation={core.convo.current}
    {rename}
    {withShare}
    class={triggerClass}
  />
{:else}
  <Button
    variant="ghost"
    disabled
    aria-label={m.common_a11y_conversation_actions()}
    class={triggerClass}
  >
    <Ellipsis class="size-4" />
  </Button>
{/if}
