<script lang="ts">
  import type { AgreedNudge } from "$lib/components/circleChat/types";
  import Handshake from "@lucide/svelte/icons/handshake";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    others: ReadonlyArray<AgreedNudge>;
    onselect: (postId: string) => void;
  }

  const { others, onselect }: Props = $props();

  const count = $derived(others.length);
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area class="inline-flex shrink-0">
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class="relative inline-flex h-4 shrink-0 items-center rounded-full bg-muted px-1.5 before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] text-[11px] font-medium leading-none tabular-nums text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.circle_chat_machine_agreed_more_label({ count })}
          data-agreed-more=""
        >
          {m.circle_chat_machine_agreed_more({ count })}
        </button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circle_chat_machine_agreed_heading()}
    dropdownAlign="start"
    dropdownSideOffset={6}
    dropdownClass="max-h-72 w-72 overflow-y-auto"
  >
    <DropdownContextMenu.Group>
      <DropdownContextMenu.GroupHeading>
        {m.circle_chat_machine_agreed_heading()}
      </DropdownContextMenu.GroupHeading>
      {#each others as nudge (nudge.postId)}
        <DropdownContextMenu.Item
          closeOnSelect
          onSelect={() => onselect(nudge.postId)}
          class="gap-2"
        >
          <Handshake class="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span class="min-w-0 flex-1 truncate">{nudge.title}</span>
        </DropdownContextMenu.Item>
      {/each}
    </DropdownContextMenu.Group>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
