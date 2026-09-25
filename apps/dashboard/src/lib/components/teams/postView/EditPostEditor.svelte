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

  // svelte-ignore state_referenced_locally -- these props select create-time editor content
  const titleEditor = createTiptap({
    type: "title",
    content: editDrafts.get(titleEditKey) ?? null,
    disableDefaultExtensions: true,
    autofocus: "end",
    placeholder: m.circles_edit_post_title_placeholder(),
    onContentChangeSync: () => debouncedTitleUpdate(),
    onEscapeEnd: () => contentEditor.focus("start"),
  });
  // svelte-ignore state_referenced_locally -- these props select create-time editor content
  const contentEditor = createTiptap({
    type: "posts",
    content: editDrafts.get(contentEditKey) ?? null,
    placeholder: m.circles_edit_post_placeholder(),
    onContentChangeSync: () => debouncedContentUpdate(),
    onEscapeStart: () => titleEditor.focus("end"),
  });

  const handleAttachFile = () => {
    contentEditor.editor.commands.attachFile();
  };

  const handleConfirm = async () => {
    const trimmedTitle = trimJsonContent(titleEditor.getJSON());
    if (trimmedTitle.content?.length === 0) return;

    const trimmedContent = trimJsonContent(contentEditor.getJSON());
    if (trimmedContent.content?.length === 0) return;

    const { ready } = getContentStatus(trimmedContent);
    if (!ready) return;

    const { client, server } = z.mutate(
      mutators.post.edit({ id: postId, title: trimmedTitle, content: trimmedContent }),
    );

    try {
      await client;
    } catch (e) {
      standardErrorHandlerFactory(m.circles_edit_post_failed())(e);
      return;
    }
    server.catch(standardErrorHandlerFactory(m.circles_edit_post_failed()));

    editDrafts.confirm(titleEditKey);
    editDrafts.confirm(contentEditKey);
  };

  const handleCancel = () => {
    editDrafts.cancel(titleEditKey);
    editDrafts.cancel(contentEditKey);
  };

  const debouncedTitleUpdate = useDebounce(
    () => editDrafts.update(titleEditKey, titleEditor.getJSON()),
    500,
  );
  const debouncedContentUpdate = useDebounce(
    () => editDrafts.update(contentEditKey, contentEditor.getJSON()),
    500,
  );

  // Flush the live editor content into the drafts on key change or unmount. Editor state
  // outlives editor.destroy(), so this is safe regardless of teardown ordering.
  $effect(() => {
    const tKey = titleEditKey;
    const cKey = contentEditKey;
    return () => {
      editDrafts.update(tKey, titleEditor.getJSON());
      editDrafts.update(cKey, contentEditor.getJSON());
    };
  });

  const editHotkeys = createHotkeysAttachment([
    { hotkey: "Escape", callback: handleCancel },
    { hotkey: "Mod+Enter", callback: handleConfirm },
  ]);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={cn("flex w-full flex-col gap-6", className)}
  {@attach editHotkeys}
  {@attach contentEditor.scrollTarget}
>
  <Tiptap
    controller={titleEditor}
    fuckYourPadding
    class="text-2xl font-semibold tracking-tight sm:text-3xl"
  />
  <Tiptap controller={contentEditor} fuckYourPadding />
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
