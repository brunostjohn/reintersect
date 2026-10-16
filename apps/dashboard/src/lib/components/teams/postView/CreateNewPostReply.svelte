<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { Attachment } from "svelte/attachments";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { floatingReplyPane } from "./floatingReplyPane.svelte";
  import type { ConversationEvent } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import {
    createTiptap,
    getDocStatus,
    setIntegrationInsertTarget,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { IsPhone, ViewportFrame } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { watch } from "runed";
  import { onMount, type Snippet } from "svelte";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import ConnectComposerNotice from "$lib/components/connect/ConnectComposerNotice.svelte";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { usePostVideoMoments } from "$lib/components/teams/postView/postVideoMoments.svelte";
  import { useQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import { useReplyComposerChoices } from "$lib/components/teams/postView/replyComposerChoices.svelte";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { useReplyResolution } from "$lib/components/teams/postView/replyResolution.svelte";
  import { useReplyTargetRow } from "$lib/components/teams/postView/replyTargetRow.svelte";
  import { restoreUnsentReply } from "$lib/components/teams/postView/unsentReply";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { insertPickedGif } from "$lib/gifs/insertPickedGif";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { AgentThreadPlaceholder } from "$lib/mentions/agentThreadPlaceholder.svelte";
  import {
    sealMentionPinnedItems,
    useReintersectMentioned,
  } from "$lib/mentions/reintersectMention.svelte";
  import { provideRosterMentions } from "$lib/mentions/rosterMentionScope.svelte";
  import { useSendKeyPreferences } from "$lib/preferences";
  import FloatingReplyComposer from "./FloatingReplyComposer.svelte";
  import { POST_FLOATING_SURFACE_CLASS } from "./postFloatingSurface";
  import { expandedReplyEscape } from "./replyComposerExpansion";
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
  const target = useReplyTargetRow(() => ({
    postId: post.id,
    teamId: post.teamId,
    targetId,
    loadedTarget,
  }));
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

  let actionActive = $state(false);
  let maximized = $state(false);

  const threadPlaceholder = new AgentThreadPlaceholder({
    targetId: () => targetId,
    targetReply: () => target.row?.reply,
    controller: () => tiptap,
  });
  provideRosterMentions(() => post.teamId);
  setIntegrationInsertTarget(() => ({
    kind: "circle",
    circleId: post.teamId,
    conversationId: post.id,
  }));
  const tiptap = createTiptap({
    type: "comments",
    placeholder: () => threadPlaceholder.placeholder,
    editorLabel: m.circles_reply_editor_label(),
    editorClass: "px-5",
    onSend: () => handleSend(),
    extensions: [
      expandedReplyEscape({
        isExpanded: () => maximized,
        collapse: () => {
          maximized = false;
        },
      }),
    ],
    onEmptyEscape: () => {
      if (maximized || !targetId) return false;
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
  const agentMentioned = useReintersectMentioned(tiptap);
  const choices = useReplyComposerChoices(() => ({
    teamId: post.teamId,
    external: post.team?.external === true,
    root: post,
    target: target.row?.reply,
    targetId,
    mentionsAgent: agentMentioned.current,
  }));
  const resolution = useReplyResolution({
    resolving: () => choices.resolving,
    clearResolve: () => choices.setResolveOnSend(false),
    onConfirmSend: () => sendReply(),
  });
  useLocalEditorDraft({
    scope: "reply",
    id: () => post.id,
    teamId: () => post.teamId,
    controller: tiptap,
    targetReplyId: () => composer.floatingTargetId,
    onRestoreTarget: (id) => composer.restoreTarget(id),
    internal: () => choices.internalChoice,
    onRestoreInternal: choices.restoreInternal,
  });
  const expanded = $derived(
    tiptap.isFocused || !tiptap.isBlank || actionActive || choices.resolving || choices.internalOn,
  );
  const canSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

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
    if (!target.unavailable) return;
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
    if (target.row?.replyId) onNavigateTarget();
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

  const send = useZeroMutation(() => ({
    mutator: mutators.comment.create,
    errorMessage: m.circles_reply_send_failed(),
    onMutate: () => ({
      document: tiptap.editor.state.doc,
      resolve: resolution.beginSend(),
      internalBehindMention: choices.internalBehindMention,
    }),
    onSuccess: (args, context) => {
      if (!tiptap.isAttached) return;
      if (context?.document.eq(tiptap.editor.state.doc)) {
        maximized = false;
        tiptap.clear();
        typingState.stopTyping();
        choices.resetInternal();
      }
      onCreated(args.id, args.repliesToId);
    },
    onError: () => resolution.failSend(),
    onServerFailure: (_failure, { repliesToId, internal }, context) => {
      if (!(tiptap.isAttached && context) || context.document.eq(tiptap.editor.state.doc)) return;
      const content = context.document.toJSON();
      restoreUnsentReply({
        draftEmpty: () => getDocStatus(tiptap.editor.state.doc).isEmpty,
        restore: () => {
          if (repliesToId) composer.open(repliesToId);
          else composer.replyToPost();
          tiptap.setContent(content);
          choices.setInternal(context.internalBehindMention ?? internal ?? false);
        },
      });
    },
    onServerSettled: async (outcome, args, context) => {
      if (context?.resolve) await resolution.settleSend(outcome, args.id);
    },
  }));

  const sendBlocked = $derived(
    send.isPending ||
      resolution.sending ||
      target.pending ||
      target.error ||
      (choices.resolving && decisions.loading),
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
      internal: choices.sendsInternal,
      internalDefault: choices.internalDefault,
    });
    if (isPhone.current) tiptap.editor.commands.blur();
    else tiptap.focus(undefined, { scrollIntoView: false });
  };

  const shareGate = useMentionShareGate({
    audience: () =>
      post.team
        ? { kind: "circle", id: post.team.id, name: post.team.name, emoji: post.team.emoji }
        : undefined,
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
    if (resolution.holdForDecisionUpdate()) return;

    sendReply();
  };

  const attachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const insertEmoji = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);
</script>

<FloatingReplyComposer
  bind:maximized
  onExpand={() => analytics.capture("post_reply_composer_expanded", { post_id: post.id })}
  onFocusEditor={() => {
    tiptap.focus(undefined, { scrollIntoView: false });
    tiptap.editor.commands.scrollIntoView();
  }}
  {expanded}
  {navigation}
  bounds={pane.bounds}
  targetLabel={target.label}
  targetName={target.name}
  targetHint={threadPlaceholder.hint}
  hasTarget={targetId !== null}
  targetPending={target.pending}
  targetError={target.error}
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
      {@attach choices.internalHotkey}
    >
      <Tiptap controller={tiptap} fuckYourPadding />
    </div>
    {#if choices.counterpart !== undefined}
      <ConnectComposerNotice
        controller={tiptap}
        workspace={choices.counterpart.displayName}
        internal={choices.internal}
        lock={choices.internalLock}
        agentAnswered={choices.agentAnswered}
      />
    {/if}
  {/snippet}
  {#snippet actions()}
    <CreateNewPostReplyActions
      {expanded}
      bind:active={actionActive}
      onSend={handleSend}
      onAttachFile={attachFile}
      onInsertEmoji={insertEmoji}
      onInsertGif={(gif) => insertPickedGif(tiptap.editor, gif)}
      teamId={post.teamId}
      readyToSend={canSend.current && !sendBlocked}
      sendsOnEnter={sendKeys.repliesSendOnEnter}
      bind:resolveOnSend={() => choices.resolving, choices.setResolveOnSend}
      canResolve={resolution.enabled}
      resolveDisabled={decisions.loading}
      resolveLocked={choices.resolveLocked}
      canMarkInternal={choices.canMarkInternal}
      bind:internal={() => choices.internal, choices.setInternal}
      internalLock={choices.internalLock}
      agentAnswered={choices.agentAnswered}
      counterpart={choices.counterpart}
    />
  {/snippet}
</FloatingReplyComposer>

<MentionShareGate gate={shareGate} />

{#if resolution.enabled}
  <UpdateDecisionDialog
    bind:open={() => resolution.dialogOpen, resolution.setDialogOpen}
    intent={resolution.intent}
    blocked={send.isPending || resolution.sending || decisions.loading}
    showResolutionNote={false}
    onConfirm={resolution.confirm}
    onOpenChange={resolution.handleOpenChange}
  />
{/if}
