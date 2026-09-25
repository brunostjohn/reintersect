<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { floatingReplyPane } from "./floatingReplyPane.svelte";
  import type { ConversationEvent } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { IsPhone, KeyboardInset } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { useSendKeyPreferences } from "$lib/preferences";
  import FloatingReplyComposer from "./FloatingReplyComposer.svelte";
  import { POST_FLOATING_SURFACE_CLASS } from "./postFloatingSurface";
  import { useThreadComposerState } from "./threadComposerState.svelte";

  interface Props {
    navigation?: Snippet;
    loadedTarget?: ConversationEvent;
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    ref?: HTMLDivElement;
    height?: number;
    pane: ReturnType<typeof floatingReplyPane>;
    onCreated: (replyId: string) => void;
    onNavigateTarget: (
      row: Pick<ConversationEvent, "id" | "sortPath"> & { replyId: string },
    ) => void;
  }

  let {
    post,
    navigation,
    loadedTarget,
    pane,
    onCreated,
    onNavigateTarget,
    ref = $bindable(),
    height = $bindable(0),
  }: Props = $props();

  const composer = useThreadComposerState();
  const isPhone = new IsPhone();
  const keyboardInset = new KeyboardInset();
  const targetId = $derived(composer.floatingTargetId);
  const target = useZeroQuery(() =>
    targetId
      ? queries.events.conversationEventByRowKey({
          postId: post.id,
          teamId: post.teamId,
          rowKey: targetId,
        })
      : undefined,
  );
  const targetRow = $derived.by(() => {
    if (!target.stale && target.complete && !target.current?.reply) return undefined;
    if (!target.stale && target.current?.replyId === targetId) return target.current;
    if (loadedTarget?.replyId === targetId) return loadedTarget;
    return undefined;
  });
  const targetPending = $derived(targetId !== null && !targetRow?.reply);
  const targetError = $derived(targetId !== null && target.error !== undefined);
  const typingState = useTyping(() =>
    targetId
      ? { kind: "reply", postId: post.id, commentId: targetId }
      : { kind: "post", postId: post.id },
  );
  const sendKeys = useSendKeyPreferences();
  const decisions = usePostDecisionState();
  const replyComposerTarget = useReplyComposerTarget();

  let resolveOnSend = $state(false);
  let resolvingReplySend = $state(false);
  let updateDecisionOpen = $state(false);
  let resolutionReplyId = $state<string | null>(null);
  let actionActive = $state(false);

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Leave a reply...",
    editorLabel: "Reply",
    editorClass: "pl-3 pr-2 @md:px-4",
    onSend: () => handleSend(),
    onEmptyEscape: () => {
      if (!targetId) return false;
      composer.replyToPost();
      return true;
    },
    onContentChangeSync: () => {
      if (!tiptap.isFocused) return;
      if (getDocStatus(tiptap.editor.state.doc).isEmpty) typingState.stopTyping();
      else typingState.startTyping();
    },
  });
  useLocalEditorDraft({
    scope: "reply",
    id: () => post.id,
    controller: tiptap,
    targetReplyId: () => composer.floatingTargetId,
    onRestoreTarget: (id) => composer.restoreTarget(id),
  });
  const expanded = $derived(tiptap.isFocused || !tiptap.isBlank || actionActive || resolveOnSend);
  const canSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);
  const targetName = $derived.by(() => {
    const author = targetRow?.reply?.author?.user;
    return author?.firstName?.trim() || userDisplayName(author, "");
  });
  const targetLabel = $derived.by(() => {
    if (targetError) return "Could not load thread";
    return targetName ? `Replying to ${targetName}’s thread` : "Replying to thread";
  });

  watch(
    () => composer.floatingFocusSignal,
    (signal) => {
      if (signal > 0) tiptap.focus(undefined, { scrollIntoView: false });
    },
  );
  watch(
    () => targetId,
    (id, previous) => {
      if (id === previous) return;
      analytics.capture("post_reply_target_changed", {
        post_id: post.id,
        target: id ? "thread" : "post",
        has_draft: !getDocStatus(tiptap.editor.state.doc).isEmpty,
      });
    },
    { lazy: true },
  );
  $effect(() => {
    if (!targetId || target.stale || !target.complete || target.error || target.current?.reply)
      return;
    composer.clearFloatingTarget();
    toast.info("This thread is no longer available. Your draft is now replying to the post.");
  });

  const clearTarget = () => {
    composer.replyToPost({
      focus: !isPhone.current || tiptap.isFocused || keyboardInset.scrollPadding > 0,
    });
  };
  const clearTargetPointerDown = (event: PointerEvent) => {
    if (tiptap.isFocused) event.preventDefault();
  };
  const navigateTarget = () => {
    const row = targetRow;
    if (row?.replyId)
      onNavigateTarget({ id: row.id, sortPath: row.sortPath, replyId: row.replyId });
  };

  const registerComposer: Attachment<HTMLElement> = (element) =>
    replyComposerTarget?.register({ controller: tiptap, element });

  const handleUpdateDecisionOpenChange = (open: boolean) => {
    if (!open && resolutionReplyId !== null) {
      resolutionReplyId = null;
      resolveOnSend = false;
    }
  };

  const restoreFailedReply = (content: JSONContent, replyTarget: string | undefined) => {
    const restore = () => {
      if (replyTarget) composer.open(replyTarget);
      else composer.replyToPost();
      tiptap.setContent(content);
    };
    if (getDocStatus(tiptap.editor.state.doc).isEmpty) {
      restore();
      return;
    }
    const notice = toast.error("Your reply wasn’t sent. Your new draft is safe.", {
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: "Restore unsent reply",
        onClick: (event) => {
          event.preventDefault();
          if (!getDocStatus(tiptap.editor.state.doc).isEmpty) {
            toast.info("Send or clear your current draft before restoring the unsent reply.");
            return;
          }
          restore();
          toast.dismiss(notice);
        },
      },
    });
  };

  const send = useZeroMutation(() => ({
    mutator: mutators.comment.create,
    errorMessage: "Failed to send reply",
    onMutate: () => {
      resolvingReplySend = decisions.enabled && resolveOnSend;
      return {
        document: tiptap.editor.state.doc,
        resolve: resolvingReplySend,
      };
    },
    onSuccess: (args, context) => {
      if (!tiptap.isAttached) return;
      if (context?.document.eq(tiptap.editor.state.doc)) {
        tiptap.clear();
        typingState.stopTyping();
      }
      onCreated(args.id);
    },
    onError: () => {
      resolvingReplySend = false;
    },
    onServerFailure: (_failure, args, context) => {
      if (!tiptap.isAttached) return;
      if (context && !context.document.eq(tiptap.editor.state.doc))
        restoreFailedReply(context.document.toJSON(), args.repliesToId);
    },
    onServerSettled: async (outcome, args, context) => {
      if (!context?.resolve) return;
      try {
        if (outcome.type !== "success") return;
        resolutionReplyId = args.id;
        if (await startReplyResolution(args.id)) updateDecisionOpen = false;
      } finally {
        resolvingReplySend = false;
      }
    },
  }));

  const sendReply = () => {
    if (send.isPending || resolvingReplySend || targetPending || targetError) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    const createdAt = Date.now();
    void send.mutate({
      content: trimJsonContent(tiptap.getJSON()),
      postId: post.id,
      repliesToId: targetId ?? undefined,
      id: createId(),
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    });
    if (isPhone.current) tiptap.editor.commands.blur();
    else tiptap.focus(undefined, { scrollIntoView: false });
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

  const shareGate = useMentionShareGate({
    audience: () =>
      post.team ? { kind: "circle", teamId: post.team.id, name: post.team.name } : undefined,
    surface: "reply",
  });

  const handleSend = () => {
    if (send.isPending || resolvingReplySend || targetPending || targetError) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    shareGate.guard(tiptap.getJSON(), sendAfterGate);
  };

  const sendAfterGate = () => {
    if (send.isPending || resolvingReplySend || targetPending || targetError) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    if (decisions.enabled && resolveOnSend && decisions.decided) {
      updateDecisionOpen = true;
      return;
    }
    sendReply();
  };

  const handleUpdateDecisionConfirm = (_resolutionNote?: JSONContent) => {
    if (resolutionReplyId !== null) return startReplyResolution(resolutionReplyId);
    sendReply();
    return false;
  };

  const attachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const insertEmoji = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);
</script>

<FloatingReplyComposer
  {expanded}
  {navigation}
  bounds={pane.bounds}
  {targetLabel}
  {targetName}
  hasTarget={targetId !== null}
  {targetPending}
  {targetError}
  onClearTarget={clearTarget}
  onClearTargetPointerDown={clearTargetPointerDown}
  onNavigateTarget={navigateTarget}
  bind:ref
  bind:height
>
  {#snippet typing()}
    <TypersWrapper
      typers={typingState.activeTypers}
      containerClass={`${POST_FLOATING_SURFACE_CLASS} w-fit max-w-full px-3 py-1`}
      class="min-w-0 [&_.typing-item:not(.shimmer)]:shrink-0 [&_.shimmer]:min-w-0 [&_.shimmer]:truncate"
    />
  {/snippet}
  {#snippet editor()}
    <div {@attach tiptap.scrollTarget} {@attach registerComposer}>
      <Tiptap controller={tiptap} fuckYourPadding />
    </div>
  {/snippet}
  {#snippet actions()}
    <CreateNewPostReplyActions
      {expanded}
      bind:active={actionActive}
      onSend={handleSend}
      onAttachFile={attachFile}
      onInsertEmoji={insertEmoji}
      teamId={post.teamId}
      readyToSend={canSend.current && !send.isPending && !resolvingReplySend && !targetPending && !targetError}
      sendsOnEnter={sendKeys.repliesSendOnEnter}
      bind:resolveOnSend
      canResolve={decisions.enabled}
    />
  {/snippet}
</FloatingReplyComposer>

<MentionShareGate gate={shareGate} />

{#if decisions.enabled}
  <UpdateDecisionDialog
    bind:open={updateDecisionOpen}
    intent={resolutionReplyId === null ? "update" : "reply_and_resolve"}
    blocked={send.isPending || resolvingReplySend}
    showResolutionNote={false}
    onConfirm={handleUpdateDecisionConfirm}
    onOpenChange={handleUpdateDecisionOpenChange}
  />
{/if}
