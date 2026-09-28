<script lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { CircleDraftChannel } from "./types";
  import ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import Lock from "@lucide/svelte/icons/lock";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { channelLabel } from "$lib/components/slackImport/format";
  import { circleDisplayName } from "./circleDraftGroup";

  interface Props {
    draft: CirclesDraft;
    channel: CircleDraftChannel;
  }

  const { draft, channel }: Props = $props();

  let dropdownOpen = $state(false);

  const label = $derived(channelLabel(channel.name));
  const optionsLabel = $derived(
    channel.isPrivate
      ? m.slack_import_chip_options_private({ channel: label })
      : m.slack_import_chip_options({ channel: label }),
  );
  const targets = $derived(draft.moveTargetsFor(channel.id));
  const foldKey = $derived(draft.foldKeyFor(channel.id));
</script>

<DropdownContextMenu.Root bind:dropdownOpen>
  <DropdownContextMenu.Area class="flex min-w-0">
    <span
      class="inline-flex h-6 min-w-0 items-center rounded-md border border-border/70 bg-muted/50 text-[12px] text-foreground"
    >
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            class="flex min-w-0 items-center gap-1 rounded-l-md py-0.5 pr-1 pl-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
            aria-label={optionsLabel}
          >
            {#if channel.isPrivate}
              <Lock class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            {/if}
            <span class="min-w-0 truncate">{label}</span>
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
      <button
        type="button"
        class="flex h-full items-center rounded-r-md px-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={m.slack_import_chip_skip({ channel: label })}
        onclick={() => draft.removeChannel(channel.id)}
      >
        <X class="size-3" aria-hidden="true" />
      </button>
    </span>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content mobileAccessibleLabel={optionsLabel} dropdownClass="min-w-44">
    {#if targets.length > 0}
      <DropdownContextMenu.Sub mobileTitle={m.slack_import_chip_move_to()}>
        <DropdownContextMenu.SubTrigger>
          <ArrowRightLeft class="mr-2 size-4" />
          <span>{m.slack_import_chip_move_to()}</span>
        </DropdownContextMenu.SubTrigger>
        <DropdownContextMenu.SubContent dropdownClass="min-w-44">
          {#each targets as target (target.key)}
            <DropdownContextMenu.Item onSelect={() => draft.moveChannel(channel.id, target.key)}>
              <span class="mr-2 shrink-0" aria-hidden="true">{target.emoji}</span>
              <span class="min-w-0 flex-1 truncate">
                {circleDisplayName(target)}
              </span>
            </DropdownContextMenu.Item>
          {/each}
        </DropdownContextMenu.SubContent>
      </DropdownContextMenu.Sub>
    {/if}
    {#if foldKey !== null}
      <DropdownContextMenu.Item onSelect={() => draft.foldInto(channel.id, foldKey)}>
        <MessagesSquare class="mr-2 size-4" />
        <span>{m.slack_import_chip_fold()}</span>
      </DropdownContextMenu.Item>
    {/if}
    <DropdownContextMenu.Item onSelect={() => draft.removeChannel(channel.id)}>
      <EyeOff class="mr-2 size-4" />
      <span>{m.slack_import_chip_skip_channel()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
