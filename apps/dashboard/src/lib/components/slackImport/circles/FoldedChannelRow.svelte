<script lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { CircleFold } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
  import CirclePlus from "@lucide/svelte/icons/circle-plus";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { channelLabel } from "$lib/components/slackImport/format";
  import { circleDisplayName } from "./circleDraftGroup";

  interface Props {
    draft: CirclesDraft;
    fold: CircleFold;
    editable: boolean;
  }

  const { draft, fold, editable }: Props = $props();

  let dropdownOpen = $state(false);

  const channel = $derived(channelLabel(fold.channel.name));
  const circle = $derived(circleDisplayName(fold.group));
  const optionsLabel = $derived(m.slack_import_chip_options({ channel }));
  const targets = $derived(draft.foldTargetsFor(fold.channel.id));
</script>

<li class="flex items-start gap-3 py-1.5">
  <div class={cn("flex min-w-0 flex-1 flex-col gap-0.5", !fold.group.included && "opacity-60")}>
    <p
      class="flex min-w-0 flex-col gap-0.5 text-[13px] leading-5 sm:flex-row sm:items-center sm:gap-2"
    >
      <span class="sr-only">{m.slack_import_folded_row_label({ channel, circle })}</span>
      <span class="min-w-0 truncate" aria-hidden="true">{channel}</span>
      <span class="flex min-w-0 items-center gap-1.5" aria-hidden="true">
        <ArrowRight class="size-3.5 shrink-0 text-muted-foreground" />
        <span class="shrink-0">{fold.group.emoji}</span>
        <span class="min-w-0 truncate">{circle}</span>
      </span>
    </p>

    {#if fold.channel.proposedReason}
      <p class="text-pretty text-[11px] leading-4 text-muted-foreground">
        {fold.channel.proposedReason}
      </p>
    {/if}
  </div>

  {#if editable}
    <DropdownContextMenu.Root bind:dropdownOpen>
      <DropdownContextMenu.Area class="-my-1 -mr-1.5 flex shrink-0">
        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <button
              {...props}
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-haspopup="menu"
              aria-expanded={dropdownOpen}
              aria-label={optionsLabel}
            >
              <Ellipsis class="size-4" aria-hidden="true" />
            </button>
          {/snippet}
        </DropdownContextMenu.Button>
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
                <DropdownContextMenu.Item
                  onSelect={() => draft.foldInto(fold.channel.id, target.key)}
                >
                  <span class="mr-2 shrink-0" aria-hidden="true">{target.emoji}</span>
                  <span class="min-w-0 flex-1 truncate">{circleDisplayName(target)}</span>
                </DropdownContextMenu.Item>
              {/each}
            </DropdownContextMenu.SubContent>
          </DropdownContextMenu.Sub>
        {/if}
        <DropdownContextMenu.Item onSelect={() => draft.includeAsOwn(fold.channel.id)}>
          <CirclePlus class="mr-2 size-4" />
          <span>{m.slack_import_folded_make_circle()}</span>
        </DropdownContextMenu.Item>
        <DropdownContextMenu.Item onSelect={() => draft.removeChannel(fold.channel.id)}>
          <EyeOff class="mr-2 size-4" />
          <span>{m.slack_import_chip_skip_channel()}</span>
        </DropdownContextMenu.Item>
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  {/if}
</li>
