<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap/svelte";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { useZero } from "$lib/components/zero";
  import { useTyping } from "$lib/hooks";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    ref?: HTMLDivElement;
    focused?: boolean;
  }

  let { post, ref = $bindable(), focused = $bindable(false) }: Props = $props();

  const auth = useAuthContext();
  const typing = useTyping(() => ({ kind: "post", postId: post.id }));
  const z = useZero();
  const sendKeys = useSendKeyPreferences();

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Leave a reply...",
    saveKey: () => `${auth.orgId}::${auth.memberId}::postReply::${post.id}`,
    onSend: () => handleSend(),
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  const canSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  $effect(() => {
    focused = tiptap.isFocused;
  });

  const handleSend = () => {
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    const createdAt = Date.now();
    const content = trimJsonContent(tiptap.getJSON());
    const { server } = z.mutate(
      mutators.comment.create({
        content,
        postId: post.id,
        id: createId(),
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
    tiptap.editor.commands.blur();
  };

  const attachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const insertEmoji = (emoji: string) => {
    tiptap.editor.chain().focus().insertContent(emoji).run();
  };
</script>

<div class="mx-auto max-w-screen-xl px-2 pb-0 pt-3 sm:px-6 sm:pb-4 sm:pt-4 lg:px-8" bind:this={ref}>
  <TypersWrapper
    typers={typing.activeTypers}
    containerClass="-mt-1 mb-1.5 pl-3 sm:-mt-2 sm:mb-2 sm:pl-4"
  />

  <div class="flex flex-col gap-1 rounded-lg border bg-muted/50 p-2 sm:gap-2 sm:p-4">
    <Tiptap controller={tiptap} class="ml-1 sm:ml-0" fuckYourPadding />
    <CreateNewPostReplyActions
      onSend={handleSend}
      onAttachFile={attachFile}
      onInsertEmoji={insertEmoji}
      readyToSend={canSend.current}
      sendsOnEnter={sendKeys.repliesSendOnEnter}
    />
  </div>
</div>
