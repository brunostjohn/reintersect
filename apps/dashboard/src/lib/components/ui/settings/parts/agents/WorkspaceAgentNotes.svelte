<script module lang="ts">
  const NOTE_ROW_PX = 84;
  const LIST_TTL = "5m";
  const SURFACE = "workspace_settings";
  const SKELETON_WIDTHS = ["w-4/5", "w-3/5", "w-2/3"];
</script>

<script lang="ts">
  import type { NotepadNote, NotepadStartRow } from "$lib/components/circleAgentNotepad/types";
  import type {
    GetPageQuery,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { NOTEPAD_PAGE_SIZE } from "@reintersect/effect/schema";
  import { Skeleton } from "@reintersect/ui";
  import { getWorkspaceNotesPageQuery, mutators, queries } from "@reintersect/zero";
  import { Array, Predicate } from "effect";
  import NoteRow from "$lib/components/circleAgentNotepad/NoteRow.svelte";
  import { useZeroMutation, ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  const appShell = useAppShellContext();
  const headingId = $props.id();

  let controller = $state.raw<ZeroVirtualListController<NotepadNote, NotepadStartRow>>();
  let editingId = $state<string>();
  let retryEpoch = $state(0);

  const deleteNote = useZeroMutation(() => ({
    mutator: mutators.circleAgentNotepad.deleteNote,
    key: ({ id }) => id,
    errorMessage: m.circle_agent_notepad_note_delete_failed(),
    onSuccess: ({ id }) => controller?.remove([id]),
  }));
  const editNote = useZeroMutation(() => ({
    mutator: mutators.circleAgentNotepad.editNote,
    key: ({ id }) => id,
    errorMessage: m.circle_agent_notepad_note_edit_failed(),
    onSuccess: ({ id }) => controller?.refresh(id),
  }));

  const hasRows = $derived((controller?.loadedRows.length ?? 0) > 0);
  const pinned = $derived(Array.filter([editingId], Predicate.isNotUndefined));

  const getPageQuery: GetPageQuery<NotepadNote, NotepadStartRow> = ({ limit, start, dir }) => ({
    query: getWorkspaceNotesPageQuery({ limit, dir, start }),
    options: { ttl: LIST_TTL },
  });

  const getSingleQuery: GetSingleQuery<NotepadNote> = ({ id }) => ({
    query: queries.circleAgentNotepad.noteRow({ id }),
    options: { ttl: LIST_TTL },
  });

  const saveNote = (id: string, text: string) => {
    editingId = undefined;
    void editNote.mutate({ id, text, surface: SURFACE });
  };
</script>

<section class="mt-8 space-y-2.5" aria-labelledby={headingId} data-workspace-agent-notes="">
  <div class="space-y-0.5">
    <h2 id={headingId} class="text-sm font-medium text-muted-foreground">
      {m.circle_agent_notepad_notes_title()}
    </h2>
    <p class="text-pretty text-[13px] text-muted-foreground">
      {m.settings_agents_workspace_notes_description()}
    </p>
  </div>

  <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
  <div
    class={[hasRows && "overflow-clip rounded-xl border border-muted-foreground/20"]}
    role={hasRows ? "list" : undefined}
    aria-labelledby={hasRows ? headingId : undefined}
    data-notepad-list="workspace"
  >
    <ZeroVirtualList
      bind:controller
      getScrollElement={() => appShell.mainContent}
      historyKey="settings-workspace-notes"
      listContextParams={{ retryEpoch }}
      {getPageQuery}
      {getSingleQuery}
      toStartRow={({ id, createdAt }) => ({ id, createdAt })}
      getRowKey={({ id }) => id}
      pinnedRowKeys={pinned}
      pageSize={NOTEPAD_PAGE_SIZE}
      itemSize={NOTE_ROW_PX}
    >
      {#snippet children(note, _index, previousNote)}
        <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
        <div role="listitem" class="relative">
          {#if previousNote !== undefined}
            <span class="absolute inset-x-0 top-0 h-px bg-border/70" aria-hidden="true"></span>
          {/if}
          <NoteRow
            {note}
            place="workspace"
            editing={editingId === note.id}
            pending={deleteNote.isPendingFor(note.id) || editNote.isPendingFor(note.id)}
            actions={{
              onStartEdit: () => (editingId = note.id),
              onCancelEdit: () => (editingId = undefined),
              onSave: (text) => saveNote(note.id, text),
              onDelete: () => void deleteNote.mutate({ id: note.id, surface: SURFACE }),
            }}
            class="px-4 py-3 sm:px-5"
          />
        </div>
      {/snippet}

      {#snippet listSkeleton()}
        <div
          class="divide-y divide-border/70 overflow-hidden rounded-xl border border-muted-foreground/20"
          role="status"
          aria-busy="true"
          aria-label={m.circle_agent_notepad_loading_label()}
        >
          {#each SKELETON_WIDTHS as width (width)}
            <div class="flex flex-col gap-2 px-4 py-4 sm:px-5">
              <Skeleton class="h-3 {width}" />
              <Skeleton class="h-2.5 w-40" />
            </div>
          {/each}
        </div>
      {/snippet}

      {#snippet edgeIndicator()}
        <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
      {/snippet}

      {#snippet error()}
        <div
          class="flex min-h-40 flex-col items-center justify-center gap-1.5 rounded-xl border border-muted-foreground/20 px-6 text-center"
        >
          <p class="text-sm font-medium" role="alert">
            {m.circle_agent_notepad_notes_load_failed()}
          </p>
          <button
            type="button"
            class="rounded-sm text-[13px] font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => (retryEpoch += 1)}
          >
            {m.common_actions_try_again()}
          </button>
        </div>
      {/snippet}

      {#snippet empty()}
        <p
          class="flex min-h-16 items-center text-pretty rounded-xl border border-muted-foreground/20 px-4 py-3 text-[13px] text-muted-foreground sm:px-5"
        >
          {m.circle_agent_notepad_notes_empty_workspace()}
        </p>
      {/snippet}
    </ZeroVirtualList>
  </div>
</section>
