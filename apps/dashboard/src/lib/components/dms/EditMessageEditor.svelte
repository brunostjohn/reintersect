<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import {
    createTiptap,
    getContentStatus,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { mutators } from "@reintersect/zero";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { useRowSync, useZero } from "$lib/components/zero";
  import { cmdOrCtrl } from "$lib/hooks";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    messageId: string;
    editKey: string;
  }

  const { messageId, editKey }: Props = $props();

  const z = useZero();
  const rowSync = useRowSync();
  const sendKeys = useSendKeyPreferences();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(messageId);

  // svelte-ignore state_referenced_locally -- this prop selects create-time editor content
  const tiptap = createTiptap({
    type: "messages",
    content: editDrafts.get(editKey) ?? null,
    disableDefaultExtensions: true,
    autofocus: "end",
    placeholder: m.common_forms_edit_message_placeholder(),
    onSend: () => void handleConfirm(),
    onContentChangeSync: () => debouncedDraftUpdate(),
  });

  const handleConfirm = async () => {
    const trimmed = trimJsonContent(tiptap.getJSON());
    if (trimmed.content?.length === 0) return;

    const { ready } = getContentStatus(trimmed);
    if (!ready) return;

    const { client, server } = z.mutate(mutators.message.edit({ id: messageId, content: trimmed }));

    try {
      await client;
    } catch (e) {
      standardErrorHandlerFactory(m.dms_edit_failed())(e);
      return;
    }
    void server
      .then(() => rowSync?.refresh(messageId))
      .catch(standardErrorHandlerFactory(m.dms_edit_failed()));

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
<div class="w-full" {@attach editHotkeys} {@attach tiptap.scrollTarget}>
  <div class="w-full overflow-hidden">
    <Tiptap controller={tiptap} fuckYourPadding />
  </div>
  <div class="flex items-center gap-2 py-1 text-xs text-muted-foreground">
    <button type="button" onclick={handleCancel}>
      {m.dms_edit_escape_to()}
      <span class="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >{m.common_actions_cancel()}</span
      >
    </button>
    <span class="text-muted-foreground/50">·</span>
    <button type="button" onclick={() => handleConfirm()}>
      {sendKeys.messagesSendOnEnter
        ? m.common_labels_enter_key()
        : m.common_labels_modifier_enter_key({ modifier: cmdOrCtrl })}
      {m.dms_edit_to()}
      <span class="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >{m.common_actions_save()}</span
      >
    </button>
  </div>
</div>
