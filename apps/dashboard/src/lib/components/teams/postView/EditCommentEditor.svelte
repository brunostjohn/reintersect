<script lang="ts">
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import { m } from "@reintersect/copy/messages";
  import {
    createTiptap,
    getContentStatus,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { Button, cn } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { useRowSync, useZero } from "$lib/components/zero";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    commentId: string;
    editKey: string;
    class?: string;
  }

  const { commentId, editKey, class: className }: Props = $props();

  const z = useZero();
  const rowSync = useRowSync();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(commentId);

  // svelte-ignore state_referenced_locally -- this prop selects create-time editor content
  const tiptap = createTiptap({
    type: "comments",
    content: editDrafts.get(editKey) ?? null,
    autofocus: "end",
    placeholder: m.circles_edit_comment_placeholder(),
    onSend: () => void handleConfirm(),
    onContentChangeSync: () => debouncedDraftUpdate(),
  });

  const handleAttachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const handleConfirm = async () => {
    const trimmed = trimJsonContent(tiptap.getJSON());
    if (trimmed.content?.length === 0) return;

    const { ready } = getContentStatus(trimmed);
    if (!ready) return;

    const { client, server } = z.mutate(mutators.comment.edit({ id: commentId, content: trimmed }));

    try {
      await client;
    } catch (e) {
      standardErrorHandlerFactory(m.circles_edit_comment_failed())(e);
      return;
    }
    void server
      .then(() => rowSync?.refresh(commentId))
      .catch(standardErrorHandlerFactory(m.circles_edit_comment_failed()));

    editDrafts.confirm(editKey);
  };

  const handleCancel = () => {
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
  <div class="w-full overflow-hidden">
    <Tiptap controller={tiptap} fuckYourPadding />
  </div>
  <div class="flex items-center gap-2 pt-1">
    <Button
      variant="ghost"
      class="size-8 rounded-full text-muted-foreground hover:text-primary md:size-7"
      size="icon"
      onclick={handleAttachFile}
    >
      <Paperclip class="size-4 md:size-4" />
    </Button>
    <div class="ml-auto flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        class="h-8 bg-transparent text-sm md:h-7"
        onclick={handleCancel}
        >{m.common_actions_cancel()}</Button
      >
      <Button
        size="sm"
        class="h-8 border border-brand-500 bg-brand-600 text-sm text-white hover:border-brand-600 hover:bg-brand-700 md:h-7"
        onclick={() => handleConfirm()}
        >{m.common_actions_save()}</Button
      >
    </div>
  </div>
</div>
