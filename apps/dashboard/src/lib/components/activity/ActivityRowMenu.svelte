<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActivityEntry, ActivitySnoozeChoice } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import Mail from "@lucide/svelte/icons/mail";
  import MailOpen from "@lucide/svelte/icons/mail-open";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { ACTIVITY_SNOOZE_PRESETS } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    row: Snippet<[Record<string, unknown>]>;
    onmarkread: (entry: ActivityEntry) => void;
    onmarkunread: (entry: ActivityEntry) => void;
    onsnooze: (entry: ActivityEntry, choice: ActivitySnoozeChoice) => void;
    ondelete: (entry: ActivityEntry) => void;
  }

  const { entry, row, onmarkread, onmarkunread, onsnooze, ondelete }: Props = $props();

  let contextMenuOpen = $state(false);

  const ITEM = "gap-2";

  const opensMenu = (event: KeyboardEvent) =>
    event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);

  const openFromKeyboard = (event: KeyboardEvent) => {
    if (!(opensMenu(event) && event.currentTarget instanceof HTMLElement)) return;

    const { left, top, height } = event.currentTarget.getBoundingClientRect();

    event.preventDefault();
    event.currentTarget.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: left + 24,
        clientY: top + height / 2,
      }),
    );
  };
</script>

<DropdownContextMenu.Root bind:contextMenuOpen>
  <DropdownContextMenu.Area shouldOpen={() => !entry.deleted}>
    {#snippet child({ props })}
      {@render row({
        ...props,
        onkeydown: openFromKeyboard,
        "data-row-menu": contextMenuOpen ? "open" : undefined,
      })}
    {/snippet}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content mobileAccessibleLabel={m.activity_row_actions()}>
    {#if entry.unread}
      <DropdownContextMenu.Item class={ITEM} onSelect={() => onmarkread(entry)}>
        <MailOpen class="size-4 shrink-0" aria-hidden="true" />
        {m.activity_mark_read()}
      </DropdownContextMenu.Item>
    {:else}
      <DropdownContextMenu.Item class={ITEM} onSelect={() => onmarkunread(entry)}>
        <Mail class="size-4 shrink-0" aria-hidden="true" />
        {m.activity_mark_unread()}
      </DropdownContextMenu.Item>
    {/if}
    <DropdownContextMenu.Sub>
      <DropdownContextMenu.SubTrigger class={ITEM}>
        <AlarmClock class="size-4 shrink-0" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate text-start">{m.activity_snooze_conversation()}</span>
      </DropdownContextMenu.SubTrigger>
      <DropdownContextMenu.SubContent>
        {#each ACTIVITY_SNOOZE_PRESETS as option (option.preset)}
          <DropdownContextMenu.Item
            onSelect={() => onsnooze(entry, { source: "preset", preset: option.preset })}
          >
            {option.label()}
          </DropdownContextMenu.Item>
        {/each}
      </DropdownContextMenu.SubContent>
    </DropdownContextMenu.Sub>
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item class={ITEM} onSelect={() => ondelete(entry)}>
      <Trash2 class="size-4 shrink-0" aria-hidden="true" />
      {m.activity_delete()}
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
