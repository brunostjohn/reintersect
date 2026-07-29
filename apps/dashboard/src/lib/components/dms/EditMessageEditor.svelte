<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { getContentStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap/svelte";
  import { mutators } from "@reintersect/zero";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { untrack } from "svelte";
  import { useZero } from "$lib/components/zero";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    messageId: string;
    editKey: string;
  }

  const { messageId, editKey }: Props = $props();

  const z = useZero();

  // svelte-ignore state_referenced_locally
  let editContent = $state<JSONContent | null>(editDrafts.get(editKey) ?? null);

  const handleConfirm = async () => {
    if (!editContent) return;

    const trimmed = trimJsonContent($state.snapshot(editContent));
    if (!trimmed || trimmed.content?.length === 0) return;

    const { ready } = getContentStatus(trimmed);
    if (!ready) return;

    const { client, server } = z.mutate(mutators.message.edit({ id: messageId, content: trimmed }));

    try {
      await client;
    } catch (e) {
      standardErrorHandlerFactory("Failed to edit message")(e);
      return;
    }
    server.catch(standardErrorHandlerFactory("Failed to edit message"));

    editDrafts.confirm(editKey);
  };

  const handleCancel = () => {
    editDrafts.cancel(editKey);
  };

  const flushDraftUpdate = (key: string) => {
    if (editContent) {
      editDrafts.update(key, editContent);
    }
  };

  const debouncedDraftUpdate = useDebounce(() => flushDraftUpdate(editKey), 500);

  // Flush draft on key change or component unmount.
  // content needs to be captured to prevent reading message when its undefined after page navigation
  $effect(() => {
    const key = editKey;
    return () => {
      const content = untrack(() => editContent);
      if (content) {
        editDrafts.update(key, content);
      }
    };
  });

  const editHotkeys = createHotkeysAttachment([
    { hotkey: "Escape", callback: handleCancel },
    { hotkey: "Enter", callback: handleConfirm, options: { ignoreInputs: false } },
  ]);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="w-full" {@attach editHotkeys}>
  <div class="w-full overflow-hidden">
    <Tiptap
      bind:json={editContent}
      type="messages"
      disableDefaultExtensions
      fuckYourPadding
      autofocus="end"
      placeholder="Edit message..."
      onContentChange={debouncedDraftUpdate}
    />
  </div>
  <div class="flex items-center gap-2 py-1 text-xs text-muted-foreground">
    <button type="button" onclick={handleCancel}>
      Escape to
      <span class="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >Cancel</span
      >
    </button>
    <span class="text-muted-foreground/50">·</span>
    <button type="button" onclick={() => handleConfirm()}>
      Enter to
      <span class="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >Save</span
      >
    </button>
  </div>
</div>
