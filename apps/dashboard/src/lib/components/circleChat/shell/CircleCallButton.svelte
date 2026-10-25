<script lang="ts">
  import type { CircleCallMenu } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import CallActionMenu from "$lib/components/calls/CallActionMenu.svelte";

  interface Props {
    menu: CircleCallMenu;
  }

  const { menu }: Props = $props();

  const triggerId = $props.id();

  let open = $state(false);

  const tooltip = $derived(menu.live ? menu.label : m.calls_room_meeting_menu());
  const triggerLabel = $derived.by(() => {
    if (!menu.live) return m.calls_room_meeting_menu();

    return menu.presentCount > 0
      ? m.circle_chat_shell_topbar_meeting_live({ count: menu.presentCount })
      : m.circle_chat_shell_topbar_meeting_live_empty();
  });
</script>

<Dropdown.Root bind:open>
  <Dropdown.Trigger id={triggerId}>
    {#snippet child({ props: dropdownProps })}
      <Tooltip.Root delayDuration={300}>
        <Tooltip.Trigger id={triggerId}>
          {#snippet child({ props: tooltipProps })}
            <Button
              {...mergeProps(tooltipProps, dropdownProps)}
              variant="ghost"
              class={cn(
                "size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8",
                open && "bg-muted/50 text-foreground",
              )}
              disabled={menu.pending}
              aria-label={triggerLabel}
              data-circle-call-menu=""
            >
              <span class="relative inline-flex">
                <Phone class="size-[15px]" />
                {#if menu.live}
                  <span
                    class="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
                    aria-hidden="true"
                  ></span>
                {/if}
              </span>
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content><span class="tabular-nums">{tooltip}</span></Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>

  {#if open}
    <CallActionMenu intent={menu} align="end" />
  {/if}
</Dropdown.Root>
