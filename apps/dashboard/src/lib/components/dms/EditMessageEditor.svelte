<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { mutators } from "@reintersect/backend/zero";
  import { getContentStatus, Tiptap, trimJsonContent } from "@reintersect/ui/tiptap";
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

  const editDraft = $derived(editDrafts.get(editKey));

  let editContent = $state<JSONContent | null>(null);

  $effect(() => {
    if (editDraft && !editContent) {
      editContent = editDraft;
    }
    if (!editDraft) {
      editContent = null;
    }
  });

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
    editContent = null;
  };

  const handleCancel = () => {
    editDrafts.cancel(editKey);
    editContent = null;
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

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      handleCancel();
    }
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      handleConfirm();
    }
  };

  $effect(() => {
    if (!editDrafts.has(editKey)) return;
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        handleCancel();
      }
    };
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  });
</script>

{#if editContent}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="w-full" onkeydown={handleKeyDown}>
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
        Escape to <span class="text-blue-400 hover:text-blue-300">Cancel</span>
      </button>
      <span class="text-muted-foreground/50">·</span>
      <button type="button" onclick={() => handleConfirm()}>
        Enter to <span class="text-blue-400 hover:text-blue-300">Save</span>
      </button>
    </div>
  </div>
{/if}
