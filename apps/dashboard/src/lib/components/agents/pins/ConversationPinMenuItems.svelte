<script lang="ts">
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Pin from "@lucide/svelte/icons/pin";
  import PinOff from "@lucide/svelte/icons/pin-off";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useConversationPins } from "./conversationPins.svelte";

  interface Props {
    conversationId: string;
    archived?: boolean;
    movable?: boolean;
  }

  const { conversationId, archived = false, movable = false }: Props = $props();

  const pins = useConversationPins();

  const pinned = $derived(pins.isPinned(conversationId));
</script>

{#if pinned}
  <DropdownContextMenu.Item
    disabled={pins.isPending(conversationId)}
    onSelect={() => pins.unpin(conversationId)}
  >
    <PinOff class="mr-2 size-4" />
    <span>{m.agents_menu_unpin()}</span>
  </DropdownContextMenu.Item>
  {#if movable && pins.canMove(conversationId, "before")}
    <DropdownContextMenu.Item onSelect={() => pins.move(conversationId, "before")}>
      <ArrowUp class="mr-2 size-4" />
      <span>{m.agents_menu_move_pin_up()}</span>
    </DropdownContextMenu.Item>
  {/if}
  {#if movable && pins.canMove(conversationId, "after")}
    <DropdownContextMenu.Item onSelect={() => pins.move(conversationId, "after")}>
      <ArrowDown class="mr-2 size-4" />
      <span>{m.agents_menu_move_pin_down()}</span>
    </DropdownContextMenu.Item>
  {/if}
{:else if !archived}
  <DropdownContextMenu.Item
    disabled={pins.full || pins.isPending(conversationId)}
    onSelect={() => pins.pin(conversationId)}
  >
    <Pin class="mr-2 size-4" />
    <span class="min-w-0 flex-1">
      <span class="block">{m.agents_menu_pin()}</span>
      {#if pins.full}
        <span class="block text-sm leading-[1.4] text-muted-foreground md:text-[11px]">
          {m.agents_menu_pins_full()}
        </span>
      {/if}
    </span>
  </DropdownContextMenu.Item>
{/if}
