<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators } from "@reintersect/backend/zero";
  import { getContentStatus, Tiptap } from "@reintersect/tiptap/svelte";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { useZero } from "$lib/components/zero";
  import { invariant } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    ref?: HTMLDivElement;
  }

  let { post, ref = $bindable() }: Props = $props();

  let isFocused = $state(false);
  let isEmpty = $state(true);
  let canSend = $state(false);
  let previousIsEmpty = $state(true);
  const shouldStick = $derived(!isEmpty || (isEmpty && isFocused && !previousIsEmpty));

  let editorRef: Tiptap | null = $state.raw(null);
  const z = useZero();

  const updateReadyToSend = useDebounce(() => {
    if (!editorRef) {
      isEmpty = true;
      canSend = false;
      return;
    }

    const { isEmpty: newIsEmpty, ready } = getContentStatus(editorRef.getContent() as JSONContent);
    isEmpty = newIsEmpty;
    canSend = ready;
  }, 100);

  const handleSend = () => {
    if (editorRef?.isContentEmpty()) return;
    if (!canSend) return;

    z.mutate(
      mutators.comment.create({
        content: editorRef?.getTrimmedContent() as JSONContent,
        postId: post.id,
        id: createId(),
      }),
    );

    editorRef?.clearContent();
    editorRef?.blurEditor();
    isEmpty = true;
  };

  const sendHotkey = createHotkeyAttachment("Mod+Enter", handleSend, { ignoreInputs: false });

  const attachFile = () => {
    const editor = editorRef?.get();
    invariant(editor, "editor not found");
    editor.commands.attachFile();
  };

  const insertEmoji = (emoji: string) => {
    const editor = editorRef?.get();
    invariant(editor, "editor not found");
    editor.chain().focus().insertContent(emoji).run();
    updateReadyToSend();
  };
</script>

<div class="mx-auto max-w-screen-xl px-2 pb-0 pt-3 sm:px-6 sm:pb-4 sm:pt-4 lg:px-8" bind:this={ref}>
  <div
    class="flex flex-col gap-1 rounded-lg border bg-muted/50 p-2 sm:gap-2 sm:p-4"
    {@attach sendHotkey}
  >
    <Tiptap
      type="comments"
      class="ml-1 sm:ml-0"
      fuckYourPadding
      placeholder="Leave a reply..."
      onFocusChange={(focus) => {
        isFocused = focus;
        previousIsEmpty = isEmpty;
      }}
      onContentChange={updateReadyToSend}
      bind:this={editorRef}
    />
    <CreateNewPostReplyActions
      onSend={handleSend}
      onAttachFile={attachFile}
      onInsertEmoji={insertEmoji}
      readyToSend={canSend}
    />
  </div>
</div>
