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
    postId: string;
    titleEditKey: string;
    contentEditKey: string;
    class?: string;
  }

  const { postId, titleEditKey, contentEditKey, class: className }: Props = $props();

  const z = useZero();

  // svelte-ignore state_referenced_locally
  let editTitle = $state<JSONContent | null>(editDrafts.get(titleEditKey) ?? null);
  // svelte-ignore state_referenced_locally
  let editContent = $state<JSONContent | null>(editDrafts.get(contentEditKey) ?? null);
  let titleEditorRef: Tiptap | undefined = $state();
  let contentEditorRef: Tiptap | undefined = $state();

  const handleAttachFile = () => {
    contentEditorRef?.get()?.commands.attachFile();
  };

  const handleConfirm = async () => {
    if (!(editTitle && editContent)) return;

    const trimmedTitle = trimJsonContent($state.snapshot(editTitle));
    if (!trimmedTitle || trimmedTitle.content?.length === 0) return;

    const trimmedContent = trimJsonContent($state.snapshot(editContent));
    if (!trimmedContent || trimmedContent.content?.length === 0) return;

    const { ready } = getContentStatus(trimmedContent);
    if (!ready) return;

    const { client, server } = z.mutate(
      mutators.post.edit({ id: postId, title: trimmedTitle, content: trimmedContent }),
    );

    try {
      await client;
    } catch (e) {
      standardErrorHandlerFactory("Failed to edit post")(e);
      return;
    }
    server.catch(standardErrorHandlerFactory("Failed to edit post"));

    editDrafts.confirm(titleEditKey);
    editDrafts.confirm(contentEditKey);
  };

  const handleCancel = () => {
    editDrafts.cancel(titleEditKey);
    editDrafts.cancel(contentEditKey);
  };

  const flushDraft = (key: string, content: JSONContent | null) => {
    if (content) {
      editDrafts.update(key, content);
    }
  };

  const debouncedTitleUpdate = useDebounce(() => flushDraft(titleEditKey, editTitle), 500);
  const debouncedContentUpdate = useDebounce(() => flushDraft(contentEditKey, editContent), 500);

  $effect(() => {
    const tKey = titleEditKey;
    const cKey = contentEditKey;
    return () => {
      const title = untrack(() => editTitle);
      const content = untrack(() => editContent);
      if (title) {
        editDrafts.update(tKey, title);
      }
      if (content) {
        editDrafts.update(cKey, content);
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
<div class={cn("flex w-full flex-col gap-6", className)} onkeydowncapture={handleKeyDown}>
  <Tiptap
    bind:this={titleEditorRef}
    bind:json={editTitle}
    type="title"
    disableDefaultExtensions
    fuckYourPadding
    autofocus="end"
    placeholder="Edit title..."
    class="text-3xl font-semibold"
    onContentChange={debouncedTitleUpdate}
    onEscapeEnd={() => contentEditorRef?.get()?.commands.focus("start")}
  />
  <Tiptap
    bind:this={contentEditorRef}
    bind:json={editContent}
    type="posts"
    fuckYourPadding
    placeholder="Edit post..."
    onContentChange={debouncedContentUpdate}
    onEscapeStart={() => titleEditorRef?.get()?.commands.focus("end")}
  />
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
