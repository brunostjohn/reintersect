<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { useTyping } from "$lib/hooks";
  import { createId } from "@paralleldrive/cuid2";
  import { getContentStatus, Tiptap, type TiptapHandle } from "@reintersect/tiptap/svelte";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CreateNewThreadReplyActions from "$lib/components/teams/postView/CreateNewThreadReplyActions.svelte";
  import UserAvatar from "$lib/components/ui/UserAvatar.svelte";
  import { useZero } from "$lib/components/zero";
  import { invariant } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    reply: NonNullable<QueryResultType<typeof queries.replies.replies>>[number];
    typing: ReturnType<typeof useTyping>;
    class?: string;
  }

  const { reply, typing, class: className, ...rest }: Props = $props();

  const auth = useAuthContext();

  let editorRef: TiptapHandle | null = $state.raw(null);
  let isFocused = $state(false);
  const z = useZero();

  let readyToSend = $state(false);

  const updateReadyToSend = useDebounce(() => {
    if (!editorRef) return;
    const { ready } = getContentStatus(editorRef.getContent() as JSONContent);
    readyToSend = ready;
  }, 100);

  export const focusEditor = (options?: { scrollIntoView?: boolean }) => {
    editorRef?.focusEditor(undefined, options);
  };

  export const focusedScrollIntoView = () => {
    focusEditor({ scrollIntoView: true });
  };

  const handleSend = () => {
    if (editorRef?.isContentEmpty()) return;
    if (!readyToSend) return;

    z.mutate(
      mutators.comment.create({
        content: editorRef?.getTrimmedContent() as JSONContent,
        postId: reply.postId,
        id: createId(),
        repliesToId: reply.id,
      }),
    );

    typing.stopTyping();
    editorRef?.clearContent();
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

<div
  {...rest}
  class={cn(
    "mb-2 mt-2 flex flex-col gap-2 overflow-x-hidden px-2 [flex:initial] sm:mb-4 sm:px-4",
    className,
  )}
>
  <div class="flex items-center gap-1">
    <UserAvatar class="mb-auto mr-1 size-6" placeholderClass="text-[0.6rem]" />
    <div
      {@attach sendHotkey}
      class="flex w-[calc(100%-2rem)] items-end justify-end gap-2 [-webkit-box-pack:end] [flex-flow:wrap]"
    >
      <Tiptap
        type="comments"
        class="ml-1 w-full min-w-0 flex-1 [flex-basis:max-content] sm:ml-0"
        fuckYourPadding
        placeholder="Leave a reply..."
        saveKey={`${auth.orgId}::${auth.memberId}::threadReply::${reply.id}`}
        onFocusChange={handleFocusChange}
        onContentChange={handleContentChange}
        autofocus
        bind:this={editorRef}
      />
      <CreateNewThreadReplyActions
        onSend={handleSend}
        onAttachFile={attachFile}
        onInsertEmoji={insertEmoji}
        {readyToSend}
      />
    </div>
  </div>
</div>
