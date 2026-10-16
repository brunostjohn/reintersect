<script lang="ts">
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import LogIn from "@lucide/svelte/icons/log-in";
  import Pin from "@lucide/svelte/icons/pin";
  import PinOff from "@lucide/svelte/icons/pin-off";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useCirclePins } from "$lib/components/circlesAll/circlePins.svelte";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    teamId: string;
    peeking: boolean;
  }

  const { teamId, peeking }: Props = $props();

  const pins = useCirclePins();
  const join = useZeroMutation(() => ({
    mutator: mutators.circleMembership.join,
    errorMessage: m.circles_join_failed(),
  }));

  const pinned = $derived(pins.isPinned(teamId));
  const pinsFull = $derived(pins.isFull(teamId));
</script>

{#if pinned}
  <DropdownContextMenu.Item disabled={pins.isPending(teamId)} onSelect={() => pins.unpin(teamId)}>
    <PinOff class="mr-2 size-4" />
    <span>{m.circles_actions_unpin()}</span>
  </DropdownContextMenu.Item>
  {#if pins.canMove(teamId, "before")}
    <DropdownContextMenu.Item onSelect={() => pins.move(teamId, "before")}>
      <ArrowUp class="mr-2 size-4" />
      <span>{m.circles_actions_move_pin_up()}</span>
    </DropdownContextMenu.Item>
  {/if}
  {#if pins.canMove(teamId, "after")}
    <DropdownContextMenu.Item onSelect={() => pins.move(teamId, "after")}>
      <ArrowDown class="mr-2 size-4" />
      <span>{m.circles_actions_move_pin_down()}</span>
    </DropdownContextMenu.Item>
  {/if}
{:else}
  <DropdownContextMenu.Item
    disabled={pinsFull || pins.isPending(teamId)}
    onSelect={() => pins.pin(teamId)}
  >
    <Pin class="mr-2 size-4" />
    <span class="min-w-0 flex-1">
      <span class="block">{m.circles_actions_pin()}</span>
      {#if pinsFull}
        <span class="block text-sm leading-[1.4] text-muted-foreground md:text-[11px]">
          {m.circles_actions_pins_full()}
        </span>
      {/if}
    </span>
  </DropdownContextMenu.Item>
{/if}

{#if peeking}
  <DropdownContextMenu.Item disabled={join.isPending} onSelect={() => void join.mutate({ teamId })}>
    <LogIn class="mr-2 size-4" />
    <span>{m.circles_actions_join()}</span>
  </DropdownContextMenu.Item>
{/if}
