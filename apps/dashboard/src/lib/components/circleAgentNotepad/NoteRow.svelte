<script lang="ts">
  import type { NotepadNote, NotepadPlace, NoteRowActions } from "./types";
  import CornerDownRight from "@lucide/svelte/icons/corner-down-right";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { Array, Predicate } from "effect";
  import NoteTextEditor from "./NoteTextEditor.svelte";
  import { shortDateLabel } from "./notepadLabels";
  import { useNoteSource } from "./noteSource.svelte";

  interface Props {
    note: NotepadNote;
    place: NotepadPlace;
    editing: boolean;
    pending: boolean;
    actions: NoteRowActions;
    class?: string;
  }

  const { note, place, editing, pending, actions, class: className }: Props = $props();

  const source = useNoteSource(() => note.anchorPostId ?? null);

  let pendingEdit = $state(false);

  const audience = $derived.by(() => {
    if (place === "workspace") return undefined;
    if (note.audience === "workspace") return m.circle_agent_notepad_note_audience_workspace();

    return m.circle_agent_notepad_note_audience_circle();
  });
  const askedBy = $derived(
    note.requestedByMember
      ? m.circle_agent_notepad_note_asked_by({
          name: userDisplayName(note.requestedByMember.user),
        })
      : undefined,
  );
  const editedBy = $derived(
    note.editedAt !== null && note.authorMember
      ? m.circle_agent_notepad_note_edited_by({ name: userDisplayName(note.authorMember.user) })
      : undefined,
  );
  const until = $derived(
    note.expiresAt === null
      ? undefined
      : m.circle_agent_notepad_note_until({
          date: shortDateLabel({ at: note.expiresAt, now: Date.now() }),
        }),
  );
  const meta = $derived(
    Array.filter(
      [m.circle_agent_notepad_note_kind({ kind: note.kind }), audience, askedBy, editedBy, until],
      Predicate.isNotUndefined,
    ),
  );

  const handleCloseAutoFocus = (event: Event) => {
    if (!pendingEdit) return;

    event.preventDefault();
    pendingEdit = false;
    actions.onStartEdit();
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area disabled={editing || pending}>
    <div class={cn("flex items-center gap-2", className)} data-notepad-note={note.id}>
      <div class="min-w-0 flex-1">
        {#if editing}
          <NoteTextEditor
            initialText={note.text}
            onSave={actions.onSave}
            onCancel={actions.onCancelEdit}
          />
        {:else}
          <p
            class="whitespace-pre-line text-pretty break-words text-[13px] leading-5 text-foreground"
          >
            {note.text}
          </p>
        {/if}

        <p
          class="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs leading-5 text-muted-foreground"
        >
          {#each meta as item, index (index)}
            {#if index > 0}
              <span aria-hidden="true">·</span>
            {/if}
            <span>{item}</span>
          {/each}
        </p>

        {#if source.reserved}
          <div class="flex h-5 min-w-0 items-center" data-notepad-note-source="">
            {#if source.link}
              <a
                href={source.link.href}
                title={m.circle_agent_notepad_note_source()}
                class="flex min-w-0 items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CornerDownRight class="size-3 shrink-0" aria-hidden="true" />
                <span class="truncate">{source.link.title}</span>
              </a>
            {/if}
          </div>
        {/if}
      </div>

      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            disabled={pending}
            class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
            aria-label={m.circle_agent_notepad_note_options()}
          >
            <Ellipsis class="size-4" />
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    </div>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    dropdownAlign="end"
    mobileAccessibleLabel={m.circle_agent_notepad_note_options()}
    onCloseAutoFocus={handleCloseAutoFocus}
  >
    <DropdownContextMenu.Item disabled={editing} onSelect={() => (pendingEdit = true)}>
      <Pencil class="mr-2 size-4" />
      <span>{m.circle_agent_notepad_note_edit()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item destructive onSelect={actions.onDelete}>
      <Trash class="mr-2 size-4" />
      <span>{m.circle_agent_notepad_note_delete()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
