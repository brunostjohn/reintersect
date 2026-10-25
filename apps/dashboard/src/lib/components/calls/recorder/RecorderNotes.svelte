<script lang="ts">
  import type { RecorderNote } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Match } from "effect";
  import { fade } from "svelte/transition";
  import { reveal } from "$lib/components/agents/queue/queueMotion.svelte";

  interface Props {
    notes: readonly RecorderNote[];
    placement: "margin" | "fold";
    class?: string;
  }

  const { notes, placement, class: className }: Props = $props();

  const NOTE_DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  const DUE_DATE = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

  let open = $state(false);

  const label = (note: RecorderNote) =>
    Match.value(note.kind).pipe(
      Match.when("decided", () =>
        note.atMs === null
          ? m.calls_room_note_decided_undated()
          : m.calls_room_note_decided({ date: NOTE_DATE.format(note.atMs) }),
      ),
      Match.when("open", () => m.calls_room_note_open()),
      Match.when("lastTime", () =>
        m.calls_room_note_last_time({ date: NOTE_DATE.format(note.atMs ?? Date.now()) }),
      ),
      Match.exhaustive,
    );
</script>

{#snippet list()}
  <ul class="flex flex-col gap-3">
    {#each notes as note (note.id)}
      <li
        class="border-l-2 border-border pl-2.5 text-[13px] leading-snug"
        in:fade={{ duration: 150 }}
      >
        <p
          class="flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium leading-4 text-muted-foreground"
        >
          <span>{label(note)}</span>
          {#if note.kind === "open" && note.atMs !== null}
            <span aria-hidden="true">·</span>
            <span class="tabular-nums"
              >{m.calls_room_note_due({ date: DUE_DATE.format(note.atMs) })}</span
            >
          {/if}
        </p>
        <p class="mt-0.5 text-foreground/80 [overflow-wrap:anywhere] [text-wrap:pretty]">
          {note.title}
        </p>
      </li>
    {/each}
  </ul>
{/snippet}

{#if notes.length > 0}
  {#if placement === "margin"}
    <aside aria-label={m.calls_room_context()} class={className}>
      {@render list()}
    </aside>
  {:else}
    <div class={cn("flex flex-col", className)} in:reveal>
      <button
        type="button"
        class="-mx-1 flex w-fit items-center gap-1 rounded-md px-1 py-0.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        onclick={() => (open = !open)}
      >
        <span>{m.calls_room_context_count({ count: notes.length })}</span>
        <ChevronDown
          class={cn(
            "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {#if open}
        <div class="pt-2" transition:reveal>
          {@render list()}
        </div>
      {/if}
    </div>
  {/if}
{/if}
