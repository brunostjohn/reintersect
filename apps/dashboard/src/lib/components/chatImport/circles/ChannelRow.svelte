<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleDraftChannel } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox, cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { connectNoteLine } from "$lib/components/chatImport/partners/partnerCopy";
  import { CHANNEL_KIND_GLYPHS, draftChannelLabel, postCountOf } from "./channelKind";
  import { connectNote } from "./connectNote";
  import { shortDate } from "./evidenceCopy";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    channel: CircleDraftChannel;
    evidence: string;
    flagged?: boolean;
    pinned?: boolean;
    lastActivity?: boolean;
    destination?: string;
    hideCategory?: boolean;
    selectable: boolean;
    trailing?: Snippet;
  }

  const {
    channel,
    evidence,
    flagged = false,
    pinned,
    lastActivity = true,
    destination,
    hideCategory = false,
    selectable,
    trailing,
  }: Props = $props();

  const workbench = useWorkbench();
  const { draft, ui, actions, dnd } = workbench;

  const selected = $derived(selectable && draft.selection.has(channel.id));
  const label = $derived(draftChannelLabel(channel));
  const glyph = $derived(
    workbench.provider === "discord" ? CHANNEL_KIND_GLYPHS[channel.kind] : null,
  );
  const category = $derived(
    channel.categoryName && !hideCategory
      ? m.chat_import_channel_in_category({ category: channel.categoryName })
      : null,
  );
  const people = $derived(
    channel.membersUnknown
      ? null
      : m.chat_import_count_people({ count: channel.memberSourceIds.length }),
  );
  const postCount = $derived(postCountOf(channel));
  const posts = $derived(
    postCount === null ? null : m.chat_import_channel_posts({ count: postCount }),
  );
  const lastMessage = $derived(
    channel.newestMessageAt === null
      ? null
      : m.chat_import_channel_last_message({ date: shortDate(channel.newestMessageAt) }),
  );
  const meta = $derived(
    [category, people, posts, lastMessage].filter((part) => part !== null).join(" · "),
  );
  const note = $derived(
    workbench.connectNotes
      ? Option.map(connectNote(draft.overview, channel.id), connectNoteLine)
      : Option.none(),
  );
  const shownEvidence = $derived(Option.getOrElse(note, () => evidence));
  const evidenceShown = $derived(Option.isSome(note) || (pinned ?? flagged));
  const held = $derived(workbench.editable && ui.holdsChannel(channel.id));
  const reveal = $derived(
    evidenceShown
      ? ""
      : "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 group-data-[menu-open]/row:opacity-100",
  );
</script>

<div
  data-dragging={dnd.isDragged(channel.id) || undefined}
  data-menu-open={held || undefined}
  data-channel-menu={workbench.editable ? channel.id : undefined}
  class={cn(
    "group/row grid items-center gap-x-3 rounded-md px-3 py-1.5 text-[13px] leading-5 transition-[background-color,opacity] duration-150 ease-out hover:bg-muted/40 focus-within:bg-muted/40 data-[dragging]:opacity-40 data-[menu-open]:bg-muted/40",
    selectable ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]",
    selected && "bg-muted/50 hover:bg-muted/60",
  )}
  {@attach dnd.enabled && dnd.row(() => channel.id)}
>
  {#if selectable}
    <Checkbox
      class="row-span-2 @xl/rows:row-span-1"
      checked={selected}
      onCheckedChange={() => actions.toggleSelected(channel.id)}
      onkeydown={ui.focus.escapeToBulkBar}
      aria-label={m.chat_import_select_channel({ channel: label })}
    />
  {/if}

  <div class="flex min-w-0 items-center gap-3">
    <span class="flex min-w-0 shrink items-center gap-1.5">
      {#if glyph}
        <glyph.icon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {#if channel.kind !== "text"}
          <span class="sr-only">{glyph.label}</span>
        {/if}
        <span class="truncate">{channel.name}</span>
      {:else}
        <span class="truncate">{label}</span>
      {/if}
      {#if channel.isPrivate}
        <Lock class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="sr-only">{workbench.copy.channelPrivate}</span>
      {/if}
      {#if flagged}
        <span
          class="size-1.5 shrink-0 rounded-full bg-amber-500 dark:bg-amber-400"
          aria-hidden="true"
        ></span>
        <span class="sr-only">{m.chat_import_nav_worth_a_look()}</span>
      {/if}
    </span>
    {#if destination}
      <span class="shrink-0 truncate text-xs text-muted-foreground">{destination}</span>
    {/if}
    {#if category}
      <span class="hidden max-w-40 shrink truncate text-xs text-muted-foreground @xl/rows:block">
        {category}
      </span>
    {/if}
    <span
      class={cn(
        "hidden min-w-0 flex-1 truncate text-xs text-muted-foreground transition-opacity @xl/rows:block",
        reveal,
      )}
      data-connect-note={Option.isSome(note) || undefined}
    >
      {shownEvidence}
    </span>
    {#if posts}
      <span class="hidden shrink-0 text-xs text-muted-foreground tabular-nums @xl/rows:block">
        {posts}
      </span>
    {/if}
    {#if people}
      <span class="hidden shrink-0 text-xs text-muted-foreground tabular-nums @xl/rows:block">
        {people}
      </span>
    {/if}
    {#if lastActivity}
      <span
        class="hidden w-40 shrink-0 truncate text-right text-xs text-muted-foreground tabular-nums @3xl/rows:block"
      >
        {lastMessage}
      </span>
    {/if}
  </div>

  <div class="row-span-2 -my-1 flex shrink-0 items-center gap-1 @xl/rows:row-span-1">
    {@render trailing?.()}
  </div>

  <div
    class={cn(
      "grid min-w-0 text-xs text-muted-foreground @xl/rows:hidden",
      selectable ? "col-start-2" : "col-start-1",
    )}
  >
    {#if shownEvidence.length === 0}
      <span class="truncate">{meta}</span>
    {:else if evidenceShown || meta.length === 0}
      <span class="line-clamp-2 text-pretty">{shownEvidence}</span>
    {:else}
      <span
        class="col-start-1 row-start-1 truncate transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0 group-data-[menu-open]/row:opacity-0"
      >
        {meta}
      </span>
      <span class={cn("col-start-1 row-start-1 truncate transition-opacity", reveal)}>
        {shownEvidence}
      </span>
    {/if}
  </div>
</div>
