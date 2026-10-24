<script module lang="ts">
  const SURFACE = "circle_settings";

  const NOTE_ROW_ESTIMATE_PX = 64;
</script>

<script lang="ts">
  import type { CircleAgentNotesState } from "./circleAgentNotes.svelte";
  import type { CircleAgentLevelInput, NotepadNote } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { NOTEPAD_PREVIEW_LIMIT } from "@reintersect/effect/schema";
  import { buttonVariants, cn } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import { PageVirtualRows } from "$lib/components/pageRows";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroMutation } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import CircleAgentLevelControl from "./CircleAgentLevelControl.svelte";
  import NoteRow from "./NoteRow.svelte";

  interface Props {
    teamId: string;
    level: CircleAgentLevelInput;
    canEdit: boolean;
    needsSubscription: boolean;
    notes: CircleAgentNotesState;
    class?: string;
  }

  const { teamId, level, canEdit, needsSubscription, notes, class: className }: Props = $props();

  const id = $props.id();
  const appShell = useAppShellContext();

  const deleteNote = useZeroMutation(() => ({
    mutator: mutators.circleAgentNotepad.deleteNote,
    key: ({ id: noteId }) => noteId,
    errorMessage: m.circle_agent_notepad_note_delete_failed(),
  }));
  const editNote = useZeroMutation(() => ({
    mutator: mutators.circleAgentNotepad.editNote,
    key: ({ id: noteId }) => noteId,
    errorMessage: m.circle_agent_notepad_note_edit_failed(),
  }));

  let editingId = $state<string>();
  let expandedFor = $state<string>();

  const expanded = $derived(expandedFor === teamId);
  const overflows = $derived(notes.notes.length > NOTEPAD_PREVIEW_LIMIT);
  const preview = $derived(Array.take(notes.notes, NOTEPAD_PREVIEW_LIMIT));
  const pinned = $derived(editingId === undefined ? [] : [editingId]);

  const saveNote = (noteId: string, text: string) => {
    editingId = undefined;
    void editNote.mutate({ id: noteId, text, surface: SURFACE });
  };
</script>

{#snippet noteItem(note: NotepadNote, index: number)}
  <div class="relative min-w-0">
    {#if index > 0}
      <span
        class="absolute inset-x-4 top-0 h-px bg-border/70 @sm:inset-x-5"
        aria-hidden="true"
      ></span>
    {/if}
    <NoteRow
      {note}
      place="circle"
      editing={editingId === note.id}
      pending={deleteNote.isPendingFor(note.id) || editNote.isPendingFor(note.id)}
      actions={{
        onStartEdit: () => (editingId = note.id),
        onCancelEdit: () => (editingId = undefined),
        onSave: (text) => saveNote(note.id, text),
        onDelete: () => void deleteNote.mutate({ id: note.id, surface: SURFACE }),
      }}
      class="px-4 py-3 @sm:px-5"
    />
  </div>
{/snippet}

<section class={className} aria-labelledby="{id}-heading" data-circle-agent-settings="">
  <h2 id="{id}-heading" class="mb-2 text-sm font-medium text-muted-foreground">
    {m.circle_agent_notepad_section_label()}
  </h2>

  <div class="@container overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="px-4 py-4 @sm:px-5" data-circle-agent-level-section="">
      <CircleAgentLevelControl
        {teamId}
        {level}
        {canEdit}
        {needsSubscription}
        onSettingsLink={navigateWithinSettings}
      />
    </div>

    <section
      aria-labelledby="{id}-notes"
      class="border-t border-border/70"
      data-circle-agent-notes=""
    >
      <div class="flex items-center gap-3 px-4 pt-4 @sm:px-5">
        <h3 id="{id}-notes" class="min-w-0 flex-1 text-sm font-medium leading-5">
          {m.circle_agent_notepad_notes_title()}
        </h3>
        {#if overflows}
          <button
            type="button"
            class={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "-my-1.5 -mr-2.5 h-8 shrink-0 px-2.5 text-[13px] text-muted-foreground hover:text-foreground",
            )}
            aria-expanded={expanded}
            aria-controls="{id}-list"
            data-circle-agent-notes-all=""
            onclick={() => (expandedFor = expanded ? undefined : teamId)}
          >
            {expanded ? m.common_actions_show_fewer() : m.circle_agent_notepad_see_all()}
          </button>
        {/if}
      </div>

      {#if notes.failed}
        <p class="px-4 pb-4 pt-px text-[13px] text-muted-foreground @sm:px-5" role="alert">
          {m.circle_agent_notepad_notes_load_failed()}
        </p>
      {:else if notes.notes.length === 0}
        <p class="text-pretty px-4 pb-4 pt-px text-[13px] text-muted-foreground @sm:px-5">
          {m.circle_agent_notepad_notes_empty()}
        </p>
      {:else if expanded}
        <div id="{id}-list" class="pb-1 pt-0.5">
          <PageVirtualRows
            rows={notes.notes}
            key={(note) => note.id}
            estimate={() => NOTE_ROW_ESTIMATE_PX}
            scroller={appShell?.mainContent}
            label={m.circle_agent_notepad_notes_title()}
            {pinned}
          >
            {#snippet row(note, index)}
              {@render noteItem(note, index)}
            {/snippet}
          </PageVirtualRows>
        </div>
      {:else}
        <ul id="{id}-list" class="flex flex-col pb-1 pt-0.5" aria-labelledby="{id}-notes">
          {#each preview as note, index (note.id)}
            <li>{@render noteItem(note, index)}</li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
</section>
