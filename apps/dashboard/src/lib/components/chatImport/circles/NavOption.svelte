<script module lang="ts">
  import Archive from "@lucide/svelte/icons/archive";
  import Eye from "@lucide/svelte/icons/eye";
  import MessageSquareLock from "@lucide/svelte/icons/message-square-lock";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";

  const DESTINATION_ICONS = {
    review: Eye,
    conversations: MessagesSquare,
    staying: Archive,
    threads: MessageSquareLock,
  } as const;
</script>

<script lang="ts">
  import type { NavEntry } from "./workbenchView";
  import Globe from "@lucide/svelte/icons/globe";
  import Lock from "@lucide/svelte/icons/lock";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { circleDisplayName } from "./circleDraftGroup";
  import { isExistingCircle } from "./circlePrivacy";
  import { dropKey, dropTargetOf } from "./dropTargets";
  import { shownKind } from "./kindReason";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    entry: NavEntry;
    id: string;
    selected: boolean;
    active: boolean;
    onOpen: () => void;
    onMenu?: () => void;
  }

  const { entry, id, selected, active, onOpen, onMenu }: Props = $props();

  const workbench = useWorkbench();
  const { ui, dnd } = workbench;

  const target = $derived(dropTargetOf(entry));
  const targetKey = $derived(Option.getOrUndefined(Option.map(target, dropKey)));
  const over = $derived(targetKey !== undefined && dnd.isOver(targetKey));
  const menuKey = $derived(
    onMenu !== undefined && entry.kind === "circle" ? entry.circle.key : undefined,
  );
  const held = $derived(menuKey !== undefined && ui.holdsCircle(menuKey));
  const destinationLabels = $derived({
    review: m.chat_import_nav_worth_a_look(),
    conversations: m.chat_import_nav_conversations(),
    staying: workbench.copy.staysIn,
    threads: m.chat_import_nav_private_threads(),
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
<!-- biome-ignore lint/a11y/useKeyWithClickEvents: the listbox owns keyboard navigation -->
<!-- biome-ignore lint/a11y/useFocusableInteractive: options are reached through aria-activedescendant -->
<div
  {id}
  role="option"
  aria-selected={selected}
  data-active={active}
  data-drop-target={over || undefined}
  data-menu-open={held || undefined}
  data-circle-menu={menuKey}
  class={cn(
    "flex cursor-default select-none items-center gap-2.5 rounded-md px-2 text-[13px] leading-4 transition-[background-color,box-shadow] duration-150 ease-out group-focus-visible/nav:data-[active=true]:ring-2 group-focus-visible/nav:data-[active=true]:ring-inset group-focus-visible/nav:data-[active=true]:ring-ring data-[drop-target]:bg-muted data-[drop-target]:ring-2 data-[drop-target]:ring-inset data-[drop-target]:ring-ring/40",
    entry.kind === "circle" ? "h-11" : "h-9",
    selected ? "bg-muted" : "hover:bg-muted/50 data-[menu-open]:bg-muted/50",
  )}
  onclick={onOpen}
  oncontextmenu={onMenu}
  {@attach targetKey !== undefined && dnd.enabled && dnd.target(() => target)}
>
  {#if entry.kind === "circle"}
    {@const circle = entry.circle}
    <span class="w-6 shrink-0 text-center text-base leading-none" aria-hidden="true">
      {circle.emoji}
    </span>
    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="flex min-w-0 items-center gap-1.5">
        <span
          class={cn(
            "truncate",
            selected && "font-medium",
            !circle.included && "text-muted-foreground",
          )}
        >
          {circleDisplayName(circle)}
        </span>
        {#if circle.isGeneral && workbench.editable}
          <Globe class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="sr-only">{m.chat_import_general_always_included()}</span>
        {:else if circle.visibility === "private"}
          <Lock class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        {/if}
      </span>
      <span class="truncate text-[11px] leading-[1.3] text-muted-foreground tabular-nums">
        {#if !circle.included}
          {m.chat_import_circle_not_created()}
        {:else if circle.channels.length === 0}
          {m.chat_import_circle_empty_title()}
        {:else}
          {m.chat_import_count_channels({ count: circle.channels.length })}
          <span aria-hidden="true">·</span>
          {circle.visibility === "private"
            ? m.chat_import_count_people_up_to({ count: circle.people })
            : m.chat_import_count_people({ count: circle.people })}
        {/if}
        {#if circle.visibility === "private"}
          <span aria-hidden="true">·</span>
          {m.chat_import_circle_private()}
        {/if}
        {#if workbench.chat && circle.included && isExistingCircle(circle)}
          <span aria-hidden="true">·</span>
          {m.chat_import_card_existing()}
        {/if}
        {#if workbench.chat && circle.included && shownKind(circle) === "posts"}
          <span aria-hidden="true">·</span>
          {m.chat_import_card_conversations_only()}
        {/if}
      </span>
    </span>
  {:else}
    {@const DestinationIcon = DESTINATION_ICONS[entry.kind]}
    <span class="flex w-6 shrink-0 justify-center text-muted-foreground">
      <DestinationIcon class="size-4" aria-hidden="true" />
    </span>
    <span class={cn("min-w-0 flex-1 truncate", selected && "font-medium")}>
      {destinationLabels[entry.kind]}
    </span>
    <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
      {entry.count.toLocaleString()}
    </span>
  {/if}
</div>
