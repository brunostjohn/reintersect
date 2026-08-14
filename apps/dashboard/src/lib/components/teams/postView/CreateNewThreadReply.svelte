<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import type { useTyping } from "$lib/hooks";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap/svelte";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CreateNewThreadReplyActions from "$lib/components/teams/postView/CreateNewThreadReplyActions.svelte";
  import UserAvatar from "$lib/components/ui/UserAvatar.svelte";
  import { useZero } from "$lib/components/zero";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { standardErrorHandler } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    postId: string;
    repliesToId: string;
    typing: ReturnType<typeof useTyping>;
    focused?: boolean;
    class?: string;
  }

  let {
    postId,
    repliesToId,
    typing,
    focused = $bindable(false),
    class: className,
    ...rest
  }: Props = $props();

  const auth = useAuthContext();
  const z = useZero();
  const sendKeys = useSendKeyPreferences();

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Leave a reply...",
    autofocus: true,
    saveKey: () => `${auth.orgId}::${auth.memberId}::threadReply::${repliesToId}`,
    onSend: () => handleSend(),
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  const readyToSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  $effect(() => {
    focused = tiptap.isFocused;
  });

  export const focusEditor = (options?: { scrollIntoView?: boolean }) => {
    tiptap.focus(undefined, options);
  };

  export const focusedScrollIntoView = () => {
    focusEditor({ scrollIntoView: true });
  };

  const handleSend = () => {
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    const createdAt = Date.now();
    const content = trimJsonContent(tiptap.getJSON());
    const { server } = z.mutate(
      mutators.comment.create({
        content,
        postId,
        id: createId(),
        repliesToId,
        createdAt,
        eventId: createUlid(createdAt),
        threadSubscriberId: createId(),
        postSubscriberId: createId(),
      }),
    );
    void server.then((result) => {
      if (result.type === "error") {
        standardErrorHandler("Failed to send reply", result.error);
        if (!getDocStatus(tiptap.editor.state.doc).ready) tiptap.setContent(content);
      }
    });

    typing.stopTyping();
    tiptap.clear();
  };

  const attachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const insertEmoji = (emoji: string) => {
    tiptap.editor.chain().focus().insertContent(emoji).run();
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
      class="flex w-[calc(100%-2rem)] items-end justify-end gap-2 [-webkit-box-pack:end] [flex-flow:wrap]"
    >
      <Tiptap
        controller={tiptap}
        class="ml-1 w-full min-w-0 flex-1 [flex-basis:max-content] sm:ml-0"
        fuckYourPadding
      />
      <CreateNewThreadReplyActions
        onSend={handleSend}
        onAttachFile={attachFile}
        onInsertEmoji={insertEmoji}
        readyToSend={readyToSend.current}
        sendsOnEnter={sendKeys.repliesSendOnEnter}
      />
    </div>
  </div>
</div>
