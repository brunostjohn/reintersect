<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import ConversationMenuItems from "./ConversationMenuItems.svelte";

  interface Props {
    card: ConversationCard;
    teamId: string;
    hasDecision: boolean;
    class?: string;
    items?: Snippet;
    onrename: () => void;
  }

  const { card, teamId, hasDecision, class: className, items, onrename }: Props = $props();

  const circleWritable = useCircleWritable();

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const close = () => {
    dropdownOpen = false;
    contextMenuOpen = false;
  };
</script>

{#if circleWritable.current || items}
  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area>
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class={cn(
              "size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground",
              (dropdownOpen || contextMenuOpen) && "bg-muted text-foreground",
              className,
            )}
            aria-label={m.common_a11y_conversation_actions()}
            data-conversation-menu=""
          >
            <Ellipsis class="size-4" />
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>

    {#if dropdownOpen || contextMenuOpen}
      <ConversationMenuItems
        {card}
        {teamId}
        {hasDecision}
        children={items}
        {onrename}
        onclose={close}
      />
    {/if}
  </DropdownContextMenu.Root>
{/if}
