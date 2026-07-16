<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import { createId } from "@paralleldrive/cuid2";
  import { getContentStatus, Tiptap } from "@reintersect/tiptap/svelte";
  import { mutators } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { useZero } from "$lib/components/zero";
  import { useTyping } from "$lib/hooks";
  import { invariant } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    ref?: HTMLDivElement;
  }

  let { post, ref = $bindable() }: Props = $props();

  const auth = useAuthContext();

  let isFocused = $state(false);
  let isEmpty = $state(true);
  let canSend = $state(false);

  let editorRef: Tiptap | null = $state.raw(null);
  const typing = useTyping(() => ({ kind: "post", postId: post.id }));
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

    typing.stopTyping();
    editorRef?.clearContent();
    editorRef?.blurEditor();
    isEmpty = true;
  };

  const handleContentChange = () => {
    updateReadyToSend();
    if (!isFocused) return;
    if (!editorRef) return;

    typing.startTyping();
  };

  const handleFocusChange = (focus: boolean) => {
    isFocused = focus;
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
  <TypersWrapper
    typers={typing.activeTypers}
    containerClass="-mt-1 mb-1.5 pl-3 sm:-mt-2 sm:mb-2 sm:pl-4"
  />

  <div
    class="flex flex-col gap-1 rounded-lg border bg-muted/50 p-2 sm:gap-2 sm:p-4"
    {@attach sendHotkey}
  >
    <Tiptap
      type="comments"
      class="ml-1 sm:ml-0"
      fuckYourPadding
      placeholder="Leave a reply..."
      saveKey={`${auth.orgId}::${auth.memberId}::postReply::${post.id}`}
      onFocusChange={handleFocusChange}
      onContentChange={handleContentChange}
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
