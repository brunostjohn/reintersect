<script lang="ts">
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Pin from "@lucide/svelte/icons/pin";
  import PinOff from "@lucide/svelte/icons/pin-off";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { usePersonPins } from "$lib/components/peopleAll/personPins.svelte";

  interface Props {
    personId: string;
    movable?: boolean;
  }

  const { personId, movable = false }: Props = $props();

  const pins = usePersonPins();

  const pinned = $derived(pins.isPinned(personId));
</script>

{#if pinned}
  <DropdownContextMenu.Item
    disabled={pins.isPending(personId)}
    onSelect={() => pins.unpin(personId)}
  >
    <PinOff class="mr-2 size-4" />
    <span>{m.people_actions_unpin()}</span>
  </DropdownContextMenu.Item>
  {#if movable && pins.canMove(personId, "before")}
    <DropdownContextMenu.Item onSelect={() => pins.move(personId, "before")}>
      <ArrowUp class="mr-2 size-4" />
      <span>{m.people_actions_move_pin_up()}</span>
    </DropdownContextMenu.Item>
  {/if}
  {#if movable && pins.canMove(personId, "after")}
    <DropdownContextMenu.Item onSelect={() => pins.move(personId, "after")}>
      <ArrowDown class="mr-2 size-4" />
      <span>{m.people_actions_move_pin_down()}</span>
    </DropdownContextMenu.Item>
  {/if}
{:else}
  <DropdownContextMenu.Item
    disabled={pins.full || pins.isPending(personId)}
    onSelect={() => pins.pin(personId)}
  >
    <Pin class="mr-2 size-4" />
    <span class="min-w-0 flex-1">
      <span class="block">{m.people_actions_pin()}</span>
      {#if pins.full}
        <span class="block text-sm leading-[1.4] text-muted-foreground md:text-[11px]">
          {m.people_actions_pins_full()}
        </span>
      {/if}
    </span>
  </DropdownContextMenu.Item>
{/if}
