<script module lang="ts">
  const FOLDER_CHIP_LIMIT = 3;
</script>

<script lang="ts">
  import type { GranolaReferenceDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import Captions from "@lucide/svelte/icons/captions";
  import Clock from "@lucide/svelte/icons/clock";
  import Folder from "@lucide/svelte/icons/folder";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { cn } from "@reintersect/ui/utils";
  import GranolaAttendees from "./GranolaAttendees.svelte";
  import GranolaIcon from "./GranolaIcon.svelte";
  import GranolaNoteExcerpt from "./GranolaNoteExcerpt.svelte";
  import { granolaAttendeePeople, granolaOwnerLabel } from "./granolaAttendees";
  import { linearDescriptionDocument } from "./linearDescription";
  import { referenceDateLabel, referenceDurationLabel } from "./referenceFormats";
  import {
    REFERENCE_CARD_BADGE_CLASS,
    REFERENCE_CARD_OPEN_CLASS,
    REFERENCE_CARD_PHONE_OPEN_CLASS,
    REFERENCE_CARD_SEGMENT_CLASS,
    REFERENCE_TAG_CLASS,
  } from "./visual";

  interface Props {
    note: GranolaReferenceDetails;
  }

  const { note }: Props = $props();

  const isPhone = useIsPhone();
  const description = $derived(
    note.description ? linearDescriptionDocument(note.description) : null,
  );
  const date = $derived(referenceDateLabel(note.startedAt));
  const duration = $derived(referenceDurationLabel(note.durationMinutes));
  const people = $derived(granolaAttendeePeople(note.attendees));
  const owner = $derived(granolaOwnerLabel(note.ownerName, people));
  const title = $derived(note.title.trim());
  const calendarTitle = $derived(note.calendarTitle?.trim() ?? "");
  const context = $derived(calendarTitle === title ? "Granola" : calendarTitle || "Granola");
  const folders = $derived((note.folderNames ?? []).filter((folder) => folder.trim() !== ""));
  const folderChips = $derived(folders.slice(0, FOLDER_CHIP_LIMIT));
  const folderExtra = $derived(Math.max(folders.length - FOLDER_CHIP_LIMIT, 0));
  const hasWhere = $derived(folders.length > 0 || note.transcriptAvailable === true);
</script>

{#snippet openLink(cls: string, size: string)}
  <a href={note.url} target="_blank" rel="noopener noreferrer" class={cls}>
    {m.editor_references_granola_open()} <ArrowUpRight class={size} aria-hidden="true" />
  </a>
{/snippet}

<div class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-2 text-xs text-muted-foreground">
    <a
      href={note.url}
      target="_blank"
      rel="noopener noreferrer"
      class="flex min-w-0 items-center gap-1.5 {REFERENCE_CARD_SEGMENT_CLASS}"
    >
      <span class="flex shrink-0 [&>svg]:size-3"><GranolaIcon /></span>
      <span class="min-w-0 truncate">{context}</span>
    </a>
    {#if date || duration}
      <span class="ml-auto flex shrink-0 items-center gap-2.5 text-muted-foreground/70">
        {#if date}
          <span class="inline-flex items-center gap-1 whitespace-nowrap">
            <CalendarDays class="size-3.5 shrink-0" aria-hidden="true" />{date}
          </span>
        {/if}
        {#if duration}
          <span class="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
            <Clock class="size-3.5 shrink-0" aria-hidden="true" />{duration}
          </span>
        {/if}
      </span>
    {/if}
  </div>

  <a
    href={note.url}
    target="_blank"
    rel="noopener noreferrer"
    class="block {REFERENCE_CARD_SEGMENT_CLASS}"
  >
    <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">{title}</p>
  </a>

  {#if description}
    <GranolaNoteExcerpt
      content={description}
      class="text-[13px] leading-[1.5] text-muted-foreground"
    />
  {/if}

  <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground/80">
    <GranolaAttendees {people} />
    {#if owner}
      <span class="min-w-0 max-w-full truncate text-muted-foreground/70" title={owner}>
        {m.editor_references_granola_by_owner({ owner })}
      </span>
    {/if}
    {#if hasWhere}
      <span class="flex min-w-0 flex-wrap items-center gap-1.5">
        {#each folderChips as folder (folder)}
          <span
            class={cn(REFERENCE_TAG_CLASS, "max-w-[16ch] bg-muted text-muted-foreground")}
            title={folder}
          >
            <Folder class="size-3 shrink-0" aria-hidden="true" />
            <span class="truncate">{folder}</span>
          </span>
        {/each}
        {#if folderExtra > 0}
          <span
            class={cn(REFERENCE_TAG_CLASS, "max-w-[16ch] bg-muted text-muted-foreground tabular-nums")}
            >+{folderExtra}</span
          >
        {/if}
        {#if note.transcriptAvailable}
          <span class={REFERENCE_CARD_BADGE_CLASS}>
            <Captions class="size-3" aria-hidden="true" />
            {m.editor_references_granola_transcript()}
          </span>
        {/if}
      </span>
    {/if}
    {#if !isPhone.current}
      {@render openLink(REFERENCE_CARD_OPEN_CLASS, "size-3")}
    {/if}
  </div>

  {#if isPhone.current}
    {@render openLink(REFERENCE_CARD_PHONE_OPEN_CLASS, "size-4")}
  {/if}
</div>
