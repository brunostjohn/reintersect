<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import { m } from "@reintersect/copy/messages";
  import { getPolls } from "@reintersect/tiptap/isomorphic";
  import {
    createTiptap,
    getContentStatus,
    setIntegrationInsertTarget,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { AlertDialog, Button, cn } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { useRowSync, useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import {
    provideReintersectMention,
    sealMentionPinnedItems,
  } from "$lib/mentions/reintersectMention.svelte";
  import { provideRosterMentions } from "$lib/mentions/rosterMentionScope.svelte";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    commentId: string;
    postId: string;
    teamId: string;
    originalContent: JSONContent;
    editKey: string;
    class?: string;
  }

  const { commentId, postId, teamId, originalContent, editKey, class: className }: Props = $props();

  const polls = useZeroQuery(() => queries.polls.byDocument({ postId, commentId }));
  const originallyHadPolls = $derived(getPolls(originalContent).length > 0);
  const awaitingPolls = $derived(originallyHadPolls && !polls.complete);
  let confirmRemoval = $state(false);
  const rowSync = useRowSync();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(commentId);

  provideRosterMentions(() => teamId);
  provideReintersectMention({ surface: "reply", editing: true });
  setIntegrationInsertTarget(() => ({ kind: "circle", circleId: teamId, conversationId: postId }));
  // svelte-ignore state_referenced_locally -- this prop selects create-time editor content
  const tiptap = createTiptap({
    type: "comments",
    content: editDrafts.get(editKey) ?? null,
    autofocus: "end",
    placeholder: m.circles_edit_comment_placeholder(),
    onSend: () => void handleConfirm(),
    onContentChangeSync: () => debouncedDraftUpdate(),
  });
  sealMentionPinnedItems();

  const handleAttachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const edit = useZeroMutation(() => ({
    mutator: mutators.comment.edit,
    settlement: "authoritative",
    errorMessage: m.circles_edit_comment_failed(),
    onSuccess: () => {
      editDrafts.confirm(editKey);
      rowSync?.refresh(commentId);
    },
  }));

  const handleConfirm = (removalConfirmed = false) => {
    if (edit.isPending || awaitingPolls) return;
    const trimmed = trimJsonContent(tiptap.getJSON());
    if (trimmed.content?.length === 0) return;

    const { ready } = getContentStatus(trimmed);
    if (!ready) return;

    const retainedPolls = new Set(getPolls(trimmed).map((poll) => poll.id));
    const confirmedRemovedPollIds = (polls.current ?? [])
      .filter((poll) => !retainedPolls.has(poll.id) && poll.firstVotedAt !== null)
      .map((poll) => poll.id);
    if (confirmedRemovedPollIds.length > 0 && !removalConfirmed) {
      confirmRemoval = true;
      return;
    }
    confirmRemoval = false;
    void edit.mutate({ id: commentId, content: trimmed, confirmedRemovedPollIds });
  };

  const handleCancel = () => {
    if (edit.isPending) return;
    editDrafts.cancel(editKey);
  };

  const debouncedDraftUpdate = useDebounce(() => editDrafts.update(editKey, tiptap.getJSON()), 500);

  // Flush the live editor content into the draft on key change or unmount. Editor state outlives
  // editor.destroy(), so this is safe regardless of teardown ordering.
  $effect(() => {
    const key = editKey;
    return () => {
      editDrafts.update(key, tiptap.getJSON());
    };
  });

  const editHotkeys = createHotkeysAttachment([{ hotkey: "Escape", callback: handleCancel }]);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={cn("w-full", className)} {@attach editHotkeys} {@attach tiptap.scrollTarget}>
  <div class="w-full overflow-hidden" inert={edit.isPending}>
    <Tiptap controller={tiptap} fuckYourPadding />
  </div>
  <div class="flex items-center gap-2 pt-1">
    <Button
      variant="ghost"
      class="size-8 rounded-full text-muted-foreground hover:text-primary md:size-7"
      size="icon"
      disabled={edit.isPending}
      onclick={handleAttachFile}
    >
      <Paperclip class="size-4 md:size-4" />
    </Button>
    <div class="ml-auto flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        class="h-8 bg-transparent text-sm md:h-7"
        disabled={edit.isPending}
        onclick={handleCancel}
        >{m.common_actions_cancel()}</Button
      >
      <Button
        size="sm"
        class="h-8 border border-brand-500 bg-brand-600 text-sm text-white hover:border-brand-600 hover:bg-brand-700 md:h-7"
        disabled={edit.isPending || awaitingPolls}
        onclick={() => handleConfirm()}
        >{m.common_actions_save()}</Button
      >
    </div>
  </div>
</div>

<AlertDialog.Root bind:open={confirmRemoval}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.editor_poll_remove_title()}</AlertDialog.Title>
      <AlertDialog.Description>{m.editor_poll_delete_confirmation()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        onclick={() => void handleConfirm(true)}
        >{m.editor_poll_remove_save()}</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
