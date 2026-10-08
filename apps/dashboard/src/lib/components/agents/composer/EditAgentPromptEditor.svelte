<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, cn } from "@reintersect/ui";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    editKey: string;
    userMessageId: string;
    onResendEdit: (options: {
      content: JSONContent;
      userMessageId: string;
      onApplied: () => void;
    }) => Promise<boolean>;
    class?: string;
  }

  const { editKey, userMessageId, onResendEdit, class: className }: Props = $props();

  let isSaving = $state(false);

  // svelte-ignore state_referenced_locally -- this prop selects create-time editor content
  const tiptap = createTiptap({
    type: "agentPrompt",
    content: editDrafts.get(editKey) ?? null,
    autofocus: "end",
    placeholder: m.common_forms_edit_message_placeholder(),
    onSend: () => void handleConfirm(),
    onContentChangeSync: () => debouncedDraftUpdate(),
  });

  const handleConfirm = async () => {
    if (isSaving) return;

    const trimmed = trimJsonContent(tiptap.getJSON());

    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    isSaving = true;

    const resent = await onResendEdit({
      content: trimmed,
      userMessageId,
      onApplied: () => editDrafts.confirm(editKey),
    }).finally(() => {
      isSaving = false;
    });

    if (!(resent || editDrafts.has(editKey))) editDrafts.start(editKey, trimmed);
  };

  const handleCancel = () => {
    editDrafts.cancel(editKey);
  };

  const debouncedDraftUpdate = useDebounce(() => editDrafts.update(editKey, tiptap.getJSON()), 500);

  $effect(() => {
    const key = editKey;

    return () => {
      editDrafts.update(key, tiptap.getJSON());
    };
  });

  const editHotkeys = createHotkeysAttachment([{ hotkey: "Escape", callback: handleCancel }]);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={cn("bg-muted w-full rounded-3xl px-5 py-2.5", className)} {@attach editHotkeys}>
  <div class="w-full overflow-hidden">
    <Tiptap controller={tiptap} fuckYourPadding />
  </div>
  <div class="flex items-center justify-end gap-2 pt-1">
    <Button
      variant="outline"
      size="sm"
      class="h-8 bg-transparent text-sm md:h-7"
      disabled={isSaving}
      onclick={handleCancel}
      >{m.common_actions_cancel()}</Button
    >
    <Button
      size="sm"
      class="h-8 border border-brand-500 bg-brand-600 text-sm text-white hover:border-brand-600 hover:bg-brand-700 md:h-7"
      disabled={isSaving || tiptap.isBlank}
      onclick={() => void handleConfirm()}
      >{m.common_actions_save()}</Button
    >
  </div>
</div>
