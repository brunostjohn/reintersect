<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import { mutators } from "@reintersect/backend/zero";
  import { getContentStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap/svelte";
  import { Button, cn } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { untrack } from "svelte";
  import { useZero } from "$lib/components/zero";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    commentId: string;
    editKey: string;
    class?: string;
  }

  const { commentId, editKey, class: className }: Props = $props();

  const z = useZero();

  // svelte-ignore state_referenced_locally
  let editContent = $state<JSONContent | null>(editDrafts.get(editKey) ?? null);
  let editorRef: Tiptap | undefined = $state();

  const handleAttachFile = () => {
    editorRef?.get()?.commands.attachFile();
  };

  const handleConfirm = async () => {
    if (!editContent) return;

    const trimmed = trimJsonContent($state.snapshot(editContent));
    if (!trimmed || trimmed.content?.length === 0) return;

    const { ready } = getContentStatus(trimmed);
    if (!ready) return;

    const { client, server } = z.mutate(mutators.comment.edit({ id: commentId, content: trimmed }));

    try {
      await client;
    } catch (e) {
      standardErrorHandlerFactory("Failed to edit comment")(e);
      return;
    }
    server.catch(standardErrorHandlerFactory("Failed to edit comment"));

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
  // content needs to be captured to prevent reading comment when its undefined after page navigation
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
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      e.stopPropagation();
      handleConfirm();
    }
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={cn("w-full", className)} onkeydowncapture={handleKeyDown}>
  <div class="w-full overflow-hidden">
    <Tiptap
      bind:this={editorRef}
      bind:json={editContent}
      type="comments"
      fuckYourPadding
      autofocus="end"
      placeholder="Edit comment..."
      onContentChange={debouncedDraftUpdate}
    />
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
        >Cancel</Button
      >
      <Button
        size="sm"
        class="h-8 border border-brand-500 bg-brand-600 text-sm text-white hover:border-brand-600 hover:bg-brand-700 md:h-7"
        onclick={() => handleConfirm()}
        >Save</Button
      >
    </div>
  </div>
</div>
