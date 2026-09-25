<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { Attachment } from "svelte/attachments";
  import type { EmojiPick } from "$lib/customEmoji";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { mutators } from "@reintersect/zero";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import { useZero } from "$lib/components/zero";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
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
  const decisions = usePostDecisionState();
  const replyComposerTarget = useReplyComposerTarget();

  let resolveOnSend = $state(false);
  let updateDecisionOpen = $state(false);
  let sendingAndResolving = $state(false);
  let resolutionReplyId = $state<string | null>(null);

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

  const registerComposer: Attachment<HTMLElement> = (element) =>
    replyComposerTarget?.register({ controller: tiptap, element });

  const handleUpdateDecisionOpenChange = (open: boolean) => {
    if (!open && resolutionReplyId !== null) {
      resolutionReplyId = null;
      resolveOnSend = false;
    }
  };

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

  const startReplyResolution = async (replyId: string) => {
    const started = await decisions.resolve(
      { mode: "reply_and_resolve", replyId },
      "reply_and_resolve",
    );
    if (!started) {
      updateDecisionOpen = true;
      return false;
    }

    resolutionReplyId = null;
    resolveOnSend = false;
    return true;
  };

  const performSendAndResolve = async () => {
    if (decisions.pending || sendingAndResolving) return false;

    sendingAndResolving = true;
    try {
      if (resolutionReplyId !== null) return startReplyResolution(resolutionReplyId);

      const { replyId, content, server } = sendReply();
      const authoritative = await server.catch((error) => ({ type: "error" as const, error }));

      if (authoritative.type === "error") {
        standardErrorHandler("Failed to send reply", authoritative.error);
        restoreFailedReply(content);
        return false;
      }

      resolutionReplyId = replyId;
      return startReplyResolution(replyId);
    } finally {
      sendingAndResolving = false;
    }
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

  const shareGate = useMentionShareGate({
    audience: () =>
      post.team ? { kind: "circle", teamId: post.team.id, name: post.team.name } : undefined,
    surface: "reply",
  });

  const handleSend = () => {
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    shareGate.guard(tiptap.getJSON(), sendAfterGate);
  };

  const sendAfterGate = () => {
    if (!(decisions.enabled && resolveOnSend)) {
      sendWithoutResolving();
      return;
    }

    if (decisions.pending) return;

    if (decisions.decided) {
      updateDecisionOpen = true;
      return;
    }

    void performSendAndResolve();
  };

  const handleUpdateDecisionConfirm = (_resolutionNote?: JSONContent) => performSendAndResolve();

  const attachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const insertEmoji = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);
</script>

<div
  class="mx-auto max-w-screen-xl px-2 pb-0 pt-3 sm:px-6 sm:pb-4 sm:pt-4 lg:px-8"
  bind:this={ref}
  {@attach registerComposer}
>
  <TypersWrapper
    typers={typing.activeTypers}
    containerClass="-mt-1 mb-1.5 pl-3 sm:-mt-2 sm:mb-2 sm:pl-4"
  />

  <div
    {@attach tiptap.scrollTarget}
    class="flex flex-col gap-1 rounded-lg border bg-muted/50 p-2 sm:gap-2 sm:p-4"
  >
    <Tiptap controller={tiptap} class="ml-1 sm:ml-0" fuckYourPadding />
    <CreateNewPostReplyActions
      onSend={handleSend}
      onAttachFile={attachFile}
      onInsertEmoji={insertEmoji}
      teamId={post.teamId}
      readyToSend={canSend.current && !(resolveOnSend && decisions.pending)}
      sendsOnEnter={sendKeys.repliesSendOnEnter}
      bind:resolveOnSend
      canResolve={decisions.enabled && !decisions.pending}
    />
  </div>
</div>

<MentionShareGate gate={shareGate} />

{#if decisions.enabled}
  <UpdateDecisionDialog
    bind:open={updateDecisionOpen}
    intent={resolutionReplyId === null ? "update" : "reply_and_resolve"}
    blocked={decisions.pending}
    showResolutionNote={false}
    onConfirm={handleUpdateDecisionConfirm}
    onOpenChange={handleUpdateDecisionOpenChange}
  />
{/if}
