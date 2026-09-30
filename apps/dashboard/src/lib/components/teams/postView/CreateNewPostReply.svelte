<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { Attachment } from "svelte/attachments";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { floatingReplyPane } from "./floatingReplyPane.svelte";
  import type { ConversationEvent } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { actorDisplayName } from "@reintersect/effect/clientUtils";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { IsPhone, ViewportFrame } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { watch } from "runed";
  import { onMount, type Snippet } from "svelte";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { usePostVideoMoments } from "$lib/components/teams/postView/postVideoMoments.svelte";
  import { useQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { AgentThreadPlaceholder } from "$lib/mentions/agentThreadPlaceholder.svelte";
  import { sealMentionPinnedItems } from "$lib/mentions/reintersectMention.svelte";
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
    viewportInsetHeight?: number;
    pane: ReturnType<typeof floatingReplyPane>;
    onCreated: (replyId: string, targetReplyId?: string) => void;
    onNavigateTarget: () => void;
    onEditLastReply: () => boolean;
  }

  let {
    post,
    navigation,
    loadedTarget,
    pane,
    onCreated,
    onNavigateTarget,
    onEditLastReply,
    ref = $bindable(),
    height = $bindable(0),
    viewportInsetHeight = $bindable(0),
  }: Props = $props();

  const composer = useThreadComposerState();
  const isPhone = new IsPhone();
  const viewportFrame = new ViewportFrame();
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
  const quoteComposer = useQuoteComposer();

  const videoMoments = usePostVideoMoments();

  let resolveOnSend = $state(false);
  let resolvingReplySend = $state(false);
  let updateDecisionOpen = $state(false);
  let resolutionReplyId = $state<string | null>(null);
  let actionActive = $state(false);

  const threadPlaceholder = new AgentThreadPlaceholder({
    targetId: () => targetId,
    targetReply: () => targetRow?.reply,
    controller: () => tiptap,
  });
  const tiptap = createTiptap({
    type: "comments",
    placeholder: () => threadPlaceholder.placeholder,
    editorLabel: m.circles_reply_editor_label(),
    editorClass: "px-5",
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
  sealMentionPinnedItems();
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
    const author = targetRow?.reply?.author;
    return author?.member?.user?.firstName?.trim() || actorDisplayName(author, "");
  });
  const targetLabel = $derived.by(() => {
    if (targetError) return m.circles_reply_target_load_failed();
    return targetName
      ? m.circles_reply_target_named_thread({ name: targetName })
      : m.circles_reply_target_thread();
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
    toast.info(m.circles_reply_target_thread_unavailable());
  });

  const clearTarget = () => {
    composer.replyToPost({
      focus: !isPhone.current || tiptap.isFocused || viewportFrame.keyboardOpen,
    });
  };
  const preserveEditorFocus = (event: MouseEvent) => {
    if (tiptap.isFocused) event.preventDefault();
  };
  const navigateTarget = () => {
    if (targetRow?.replyId) onNavigateTarget();
  };
  const editLastReplyHotkey = createHotkeyAttachment(
    "ArrowUp",
    (event) => {
      if (!(tiptap.editor.isEmpty && onEditLastReply())) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { ignoreInputs: false, preventDefault: false, stopPropagation: false },
  );

  const registerComposer: Attachment<HTMLElement> = (element) =>
    replyComposerTarget?.register({ controller: tiptap, element });
  $effect(() =>
    quoteComposer?.registerTopLevel((nodes) => {
      tiptap.editor
        .chain()
        .focus()
        .insertContent([...nodes])
        .run();
      ref?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }),
  );

  onMount(() =>
    videoMoments?.registerComposer((nodes) => {
      tiptap.editor.chain().focus("end").insertContent(nodes).scrollIntoView().run();
    }),
  );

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
    const notice = toast.error(m.circles_reply_unsent_notice(), {
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: m.circles_reply_restore_unsent(),
        onClick: (event) => {
          event.preventDefault();
          if (!getDocStatus(tiptap.editor.state.doc).isEmpty) {
            toast.info(m.circles_reply_restore_blocked());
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
    errorMessage: m.circles_reply_send_failed(),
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
      onCreated(args.id, args.repliesToId);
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

  const sendBlocked = $derived(
    send.isPending ||
      resolvingReplySend ||
      targetPending ||
      targetError ||
      (resolveOnSend && decisions.loading),
  );

  const sendReply = () => {
    if (sendBlocked) return;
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
    if (sendBlocked) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    shareGate.guard(tiptap.getJSON(), sendAfterGate);
  };

  const sendAfterGate = () => {
    if (sendBlocked) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    if (decisions.enabled && resolveOnSend && decisions.decided) {
      updateDecisionOpen = true;
      return;
    }
    sendReply();
  };

  const handleUpdateDecisionConfirm = (_resolutionNote?: JSONContent) => {
    if (decisions.loading) return false;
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
  targetHint={threadPlaceholder.hint}
  hasTarget={targetId !== null}
  {targetPending}
  {targetError}
  onClearTarget={clearTarget}
  onTargetPressStart={preserveEditorFocus}
  onNavigateTarget={navigateTarget}
  bind:ref
  bind:height
  bind:viewportInsetHeight
>
  {#snippet typing()}
    <TypersWrapper
      typers={typingState.activeTypers}
      containerClass={`${POST_FLOATING_SURFACE_CLASS} w-fit max-w-full px-3 py-1`}
      class="min-w-0 [&_.typing-item:not(.shimmer)]:shrink-0 [&_.shimmer]:min-w-0 [&_.shimmer]:truncate"
    />
  {/snippet}
  {#snippet editor()}
    <div
      data-testid="post-reply-editor-hotkeys"
      {@attach tiptap.scrollTarget}
      {@attach registerComposer}
      {@attach editLastReplyHotkey}
    >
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
      readyToSend={canSend.current && !sendBlocked}
      sendsOnEnter={sendKeys.repliesSendOnEnter}
      bind:resolveOnSend
      canResolve={decisions.enabled}
      resolveDisabled={decisions.loading}
    />
  {/snippet}
</FloatingReplyComposer>

<MentionShareGate gate={shareGate} />

{#if decisions.enabled}
  <UpdateDecisionDialog
    bind:open={updateDecisionOpen}
    intent={resolutionReplyId === null ? "update" : "reply_and_resolve"}
    blocked={send.isPending || resolvingReplySend || decisions.loading}
    showResolutionNote={false}
    onConfirm={handleUpdateDecisionConfirm}
    onOpenChange={handleUpdateDecisionOpenChange}
  />
{/if}
