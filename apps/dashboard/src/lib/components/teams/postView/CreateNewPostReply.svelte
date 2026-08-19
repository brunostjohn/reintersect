<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { mutators } from "@reintersect/zero";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import DecideAgainDialog from "$lib/components/teams/DecideAgainDialog.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { useDecisionState } from "$lib/components/teams/postView/useDecisionState.svelte";
  import { useZero } from "$lib/components/zero";
  import { useFeatureFlag, useLocalEditorDraft, useStartPostDecision, useTyping } from "$lib/hooks";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    ref?: HTMLDivElement;
    focused?: boolean;
  }

  let { post, ref = $bindable(), focused = $bindable(false) }: Props = $props();

  const typing = useTyping(() => ({ kind: "post", postId: post.id }));
  const z = useZero();
  const sendKeys = useSendKeyPreferences();
  const startDecision = useStartPostDecision();
  const decisionState = useDecisionState(() => post);
  const decisionsFeatureFlag = useFeatureFlag(
    () => "decisions",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  let resolveOnSend = $state(false);
  let decideAgainOpen = $state(false);

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Leave a reply...",
    onSend: () => handleSend(),
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  useLocalEditorDraft({ scope: "reply", id: () => post.id, controller: tiptap });
  const canSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  $effect(() => {
    focused = tiptap.isFocused;
  });

  const sendReply = () => {
    const createdAt = Date.now();
    const replyId = createId();
    const content = trimJsonContent(tiptap.getJSON());
    const { server } = z.mutate(
      mutators.comment.create({
        content,
        postId: post.id,
        id: replyId,
        createdAt,
        eventId: createUlid(createdAt),
        threadSubscriberId: createId(),
        postSubscriberId: createId(),
      }),
    );

    typing.stopTyping();
    tiptap.clear();
    tiptap.editor.commands.blur();

    return { replyId, content, server };
  };

  const restoreFailedReply = (content: ReturnType<typeof trimJsonContent>) => {
    if (!getDocStatus(tiptap.editor.state.doc).ready) tiptap.setContent(content);
  };

  const performSendAndResolve = async () => {
    const { replyId, content, server } = sendReply();
    const authoritative = await server.catch((error) => ({ type: "error" as const, error }));

    if (authoritative.type === "error") {
      standardErrorHandler("Failed to send reply", authoritative.error);
      restoreFailedReply(content);
      return;
    }

    resolveOnSend = false;
    await startDecision({ postId: post.id, anchorReplyId: replyId });
  };

  const sendWithoutResolving = () => {
    const { content, server } = sendReply();
    void server.then((result) => {
      if (result.type === "error") {
        standardErrorHandler("Failed to send reply", result.error);
        restoreFailedReply(content);
      }
    });
  };

  const handleSend = () => {
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    if (!(decisionsFeatureFlag.flagValue && resolveOnSend)) {
      sendWithoutResolving();
      return;
    }

    if (decisionState.decided) {
      decideAgainOpen = true;
      return;
    }

    void performSendAndResolve();
  };

  const handleDecideAgainConfirm = () => {
    decideAgainOpen = false;
    void performSendAndResolve();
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
      bind:resolveOnSend
      canResolve={decisionsFeatureFlag.flagValue}
    />
  </div>
</div>

{#if decisionsFeatureFlag.flagValue}
  <DecideAgainDialog bind:open={decideAgainOpen} onConfirm={handleDecideAgainConfirm} />
{/if}
