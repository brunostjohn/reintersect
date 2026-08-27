<script lang="ts">
  import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { AgentEventRow } from "$lib/components/agents/agentRow";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import { ProgressiveBlur, ScrollButton } from "@reintersect/ui";
  import { getInitialAgentConversationEventPageQuery, queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import AgentConversationNotFound from "$lib/components/agents/AgentConversationNotFound.svelte";
  import AgentMessageList from "$lib/components/agents/AgentMessageList.svelte";
  import { chatOverridesByMessageId, toAgentRows } from "$lib/components/agents/agentRow";
  import CopiedFromChip from "$lib/components/agents/CopiedFromChip.svelte";
  import {
    ConversationSession,
    type ConversationSessionDeps,
  } from "$lib/components/agents/conversationSession.svelte";
  import {
    type AgentChatDevToolsHandle,
    agentDevtoolsSeam,
  } from "$lib/components/agents/devtoolsSeam.svelte";
  import { isConversationPendingGeneration } from "$lib/components/agents/generationStatus.svelte";
  import { setComposerSendContext } from "$lib/components/agents/mdx/composerSendContext";
  import { isMoreAdvanced } from "$lib/components/agents/messageProgress";
  import PromptInput from "$lib/components/agents/PromptInput.svelte";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import { isRunTriggeredByMe } from "$lib/components/agents/runOwnership";
  import { conversationHasShares } from "$lib/components/agents/shareEntries";
  import { getTurnPhase } from "$lib/components/agents/turnState";
  import { isPendingClientToolPart } from "$lib/components/agents/useClientTools.svelte";
  import { createComposerSend } from "$lib/components/agents/useComposerSend.svelte";
  import { useConversationAttention } from "$lib/components/agents/useConversationAttention.svelte";
  import { useGenerationControl } from "$lib/components/agents/useGenerationControl.svelte";
  import { useMessageFeedback } from "$lib/components/agents/useMessageFeedback.svelte";
  import { useTurnRewrite } from "$lib/components/agents/useTurnRewrite.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { usePermalinkHash, useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import { dev } from "$lib/utils";
  import { conversationMessageMeta, type MessageAuthor } from "./eventsToChatMessages";
  import ShareConversationPopover from "./sharing/ShareConversationPopover.svelte";

  const RECONNECT_SETTLE_DELAY_MS = 1500;
  const RECONNECT_BACKOFF_STEP_MS = 1000;
  const RECONNECT_MAX_ATTEMPTS = 5;
  const SCROLL_BUTTON_GAP_PX = 12;
  const BOTTOM_THRESHOLD_PX = 50;

  interface Props {
    id?: string;
    resetToken?: number;
  }

  const { id, resetToken = 0 }: Props = $props();

  const auth = useAuthContext();

  const sessionDeps: ConversationSessionDeps = {
    modelId: () => modelId,
    modelVendor: () => modelVendor,
    modelReasoningEffort: () => modelReasoningEffort,
  };
  const createSession = (
    nextId: string | undefined,
    nextToken: number,
    seedMessages: AgentUIMessage[],
  ) =>
    new ConversationSession({ id: nextId, resetToken: nextToken, seedMessages, deps: sessionDeps });

  // svelte-ignore state_referenced_locally
  let session = $state.raw(createSession(id, resetToken, []));

  const conversationId = $derived(
    session.routeId === id ? (session.createdConversationId ?? id) : id,
  );

  const convo = useZeroQuery(() =>
    conversationId === undefined ? undefined : queries.ai.conversation({ id: conversationId }),
  );
  const messages = useZeroQuery(
    () =>
      conversationId === undefined
        ? undefined
        : getInitialAgentConversationEventPageQuery({ conversationId }),
    () => ({ ttl: "5m" }),
  );
  const newestEvents = $derived((messages.current ?? []).toReversed());
  const uiMessages = $derived(toAgentRows(newestEvents).map((row) => row.message));
  const messageMeta = $derived(conversationMessageMeta(newestEvents));
  const conversationMissing = $derived(id !== undefined && convo.notFound && !convo.stale);

  untrack(() => {
    session.chat.messages = $state.snapshot(uiMessages) as AgentUIMessage[];
  });

  watch.pre(
    [() => id, () => resetToken],
    ([nextId, nextToken]) => {
      if (nextToken === session.resetToken && session.matches(nextId)) {
        session.routeId = nextId;
        return;
      }

      const seedMessages =
        nextId === undefined || messages.stale
          ? []
          : ($state.snapshot(uiMessages) as AgentUIMessage[]);
      listController = undefined;
      awayFromBottom = false;
      session.dispose();
      session = createSession(nextId, nextToken, seedMessages);
    },
    { lazy: true },
  );

  useTitle((ts) => {
    ts.title = conversationMissing
      ? "Not found - Reintersect"
      : `${convo.current?.title ?? "New Chat"} - Reintersect`;
  });

  useConversationAttention({
    conversationId: () => conversationId,
    conversationReady: () => convo.current !== undefined,
    lastRespondedAt: () => convo.current?.lastRespondedAt ?? undefined,
  });

  const devForcedModel = $derived(dev ? (agentDevtoolsSeam.store?.forcedModel ?? null) : null);

  const modelId = $derived(
    session.modelIdOverride ?? convo.current?.modelId ?? devForcedModel?.modelId,
  );
  const modelVendor = $derived(
    session.modelVendorOverride ?? convo.current?.modelProvider ?? devForcedModel?.vendor,
  );
  const modelReasoningEffort = $derived(
    session.hasModelReasoningEffortOverride
      ? session.modelReasoningEffortOverride
      : (convo.current?.reasoningEffort ?? undefined),
  );

  const ongoingStreamId = $derived(convo.current?.ongoingStreamId ?? null);
  const generationRequestedAt = $derived(convo.current?.generationRequestedAt ?? null);
  const isPendingGeneration = $derived(
    isConversationPendingGeneration({ ongoingStreamId, generationRequestedAt }),
  );

  const hasMultipleParticipants = $derived(convo.current?.hasMultipleParticipants ?? false);
  const generationRequestedById = $derived(convo.current?.generationRequestedById ?? null);
  const runTriggeredByMe = $derived(
    isRunTriggeredByMe({
      conversationOwnerId: convo.current?.memberId,
      generationRequestedById,
      myMemberId: auth.memberId,
    }),
  );
  const isGuestConversation = $derived(
    convo.current !== undefined && convo.current.memberId !== auth.memberId,
  );
  const reactionsEnabled = $derived(
    convo.current !== undefined && conversationHasShares(convo.current),
  );

  const selfPerson = useZeroQuery(() =>
    hasMultipleParticipants ? queries.people.person({ memberId: auth.memberId }) : undefined,
  );
  const selfAuthor = $derived.by((): MessageAuthor | undefined => {
    if (!hasMultipleParticipants) return undefined;

    const user = selfPerson.current?.user;

    if (user === undefined) return undefined;

    return {
      memberId: auth.memberId,
      firstName: user.firstName,
      lastName: user.lastName,
      image: user.image,
    };
  });
  const isChatIdle = $derived(session.chat.status === "ready" || session.chat.status === "error");
  const reconnectAttempts = $derived(
    session.reconnects.streamId === ongoingStreamId ? session.reconnects.attempts : 0,
  );
  const hasExhaustedReconnects = $derived(
    (dev && agentDevtoolsSeam.store?.forceExhaustedReconnects === true) ||
      (ongoingStreamId !== null && isChatIdle && reconnectAttempts >= RECONNECT_MAX_ATTEMPTS),
  );

  const generation = useGenerationControl(() => ({
    chat: session.chat,
    conversationId,
    ongoingStreamId,
    isPendingGeneration,
  }));

  const composerSend = createComposerSend(() => ({
    chat: session.chat,
    chatId: conversationId,
    generation,
    modelId,
    modelVendor,
    modelReasoningEffort,
    runTriggeredByMe,
    onConversationCreated: session.handleConversationCreated,
    onGenerationQueued: session.handleGenerationQueued,
    onGenerationRejected: session.handleGenerationRejected,
    onScrollToEnd: () => listController?.scrollToEnd(),
  }));

  setComposerSendContext(composerSend);

  const agentNoun = useAgentNoun();

  const lostConnectionError = $derived<AgentErrorData | undefined>(
    hasExhaustedReconnects
      ? {
          kind: "internal",
          phase: "failed",
          provider: null,
          title: `Lost connection to the ${agentNoun.lower}`,
          detail: "The response may still be running on our side. Try again to pick it back up.",
          retryable: true,
        }
      : undefined,
  );

  const devSimulatedError = $derived(
    dev ? (agentDevtoolsSeam.store?.simulatedError ?? null) : null,
  );

  const transportError = $derived<AgentErrorData | undefined>(
    devSimulatedError ??
      session.sendRejection ??
      lostConnectionError ??
      (session.chat.error
        ? {
            kind: "internal",
            phase: "failed",
            provider: null,
            title: `Reintersect couldn't reach the ${agentNoun.lower}`,
            detail: "The request never made it through. Nothing was charged against your plan.",
            retryable: true,
          }
        : undefined),
  );

  $effect(() => {
    if (session.isAttachedToStream || ongoingStreamId === null || !isChatIdle) return;
    if (hasExhaustedReconnects || generation.isStopping) return;

    const active = session;
    const streamId = ongoingStreamId;
    const attempts = reconnectAttempts;

    const timer = setTimeout(
      () => {
        active.reconnects = { streamId, attempts: attempts + 1 };
        active.attachToStream();
      },
      RECONNECT_SETTLE_DELAY_MS + attempts * RECONNECT_BACKOFF_STEP_MS,
    );

    return () => clearTimeout(timer);
  });

  let containerRef = $state<HTMLDivElement | null>(null);
  let bottomInset = $state(176);
  let errorCardHeight = $state(0);
  let awayFromBottom = $state(false);
  let listController = $state.raw<ZeroVirtualListController<AgentEventRow>>();

  const permalink = usePermalinkHash(() => "agentMessage");
  const errorCardOffset = $derived(transportError ? errorCardHeight : 0);

  const measureAwayFromBottom = () => {
    if (containerRef === null) return;

    const distance = containerRef.scrollHeight - containerRef.scrollTop - containerRef.clientHeight;
    awayFromBottom = distance > Math.max(BOTTOM_THRESHOLD_PX, containerRef.clientHeight / 2);
  };

  const lastChatMessage = $derived(session.chat.messages[session.chat.messages.length - 1]);

  const renderLastMessageFromChat = $derived.by(() => {
    if (lastChatMessage === undefined) return false;

    const lastZeroMessage = uiMessages[uiMessages.length - 1];

    if (lastChatMessage.role === "user") {
      return lastZeroMessage?.id !== lastChatMessage.id;
    }
    if (session.chat.status === "submitted" || session.chat.status === "streaming") return true;
    if (lastZeroMessage?.id !== lastChatMessage.id) return true;

    return isMoreAdvanced(lastChatMessage, lastZeroMessage);
  });

  const penultimateChatMessage = $derived(session.chat.messages[session.chat.messages.length - 2]);

  const renderPenultimateFromChat = $derived.by(() => {
    if (!renderLastMessageFromChat) return false;
    if (penultimateChatMessage?.role !== "user") return false;

    return (
      uiMessages[uiMessages.length - 1]?.id !== penultimateChatMessage.id &&
      uiMessages[uiMessages.length - 2]?.id !== penultimateChatMessage.id
    );
  });

  const tailRows = $derived([
    ...(renderPenultimateFromChat ? [session.tailEvents.event(penultimateChatMessage)] : []),
    ...(renderLastMessageFromChat ? [session.tailEvents.event(lastChatMessage)] : []),
  ]);

  const chatRendered = $derived(chatOverridesByMessageId(tailRows));
  const newestMessages = $derived([
    ...uiMessages.filter((message) => !chatRendered.has(message.id)),
    ...chatRendered.values(),
  ]);
  const lastUserMessageId = $derived(
    newestMessages.findLast((message) => message?.role === "user")?.id,
  );
  const lastAssistantMessageId = $derived(
    newestMessages.findLast((message) => message?.role === "assistant")?.id,
  );

  const lastRenderedMessage = $derived(newestMessages.at(-1));
  const isAwaitingUser = $derived(
    lastRenderedMessage?.role === "assistant" &&
      lastRenderedMessage.parts.some(isPendingClientToolPart),
  );

  const turnPhase = $derived(
    getTurnPhase({
      status: session.chat.status,
      ongoingStreamId,
      isPendingGeneration,
      hasExhaustedReconnects,
      isStopping: generation.isStopping,
      isAwaitingUser,
    }),
  );
  const turnSettled = $derived(turnPhase === "settled");

  const feedbackApi = useMessageFeedback(() => conversationId);

  const turnRewrite = useTurnRewrite(() => ({
    chat: session.chat,
    conversationId,
    messageMeta,
    turnSettled,
    uiMessages,
  }));

  $effect(() => {
    const store = dev ? agentDevtoolsSeam.store : null;

    if (store === null) return;

    const handle = {
      chat: session.chat,
      get conversationId() {
        return conversationId;
      },
      get ongoingStreamId() {
        return ongoingStreamId;
      },
      get turnPhase() {
        return turnPhase;
      },
      get reconnectAttempts() {
        return reconnectAttempts;
      },
      get hasExhaustedReconnects() {
        return hasExhaustedReconnects;
      },
      get isStopping() {
        return generation.isStopping;
      },
      get renderedFrom() {
        if (lastChatMessage === undefined) return null;

        return renderLastMessageFromChat ? ("chat" as const) : ("zero" as const);
      },
    } satisfies AgentChatDevToolsHandle;

    store.register(handle);

    return () => store.unregister(handle);
  });
</script>

<main class="bg-background flex h-full w-full flex-col relative">
  {#if conversationMissing}
    <div class="flex flex-1 items-center justify-center overflow-y-auto px-4">
      <AgentConversationNotFound />
    </div>
  {:else}
    <div class="relative flex-1 overflow-hidden">
      <div
        bind:this={containerRef}
        role="log"
        onscroll={measureAwayFromBottom}
        class="relative flex h-full w-full flex-col overflow-y-auto overscroll-contain px-4 pt-12"
      >
        <AgentMessageList
          bind:controller={listController}
          {conversationId}
          scroller={containerRef}
          {tailRows}
          endInset={bottomInset + 24}
          permalinkID={permalink.id}
          chat={session.chat}
          {uiMessages}
          {lastUserMessageId}
          {lastAssistantMessageId}
          lastMessageId={lastRenderedMessage?.id}
          {turnSettled}
          showUserAuthors={hasMultipleParticipants}
          {selfAuthor}
          myMemberId={auth.memberId}
          {feedbackApi}
          onRegenerate={turnRewrite.regenerate}
          onResendEdit={turnRewrite.resendEditedMessage}
          {reactionsEnabled}
        />
        {#if (listController?.total ?? 0) > 0}
          <div class="pointer-events-none sticky bottom-0 z-[9] -mx-4 h-0 shrink-0">
            <ProgressiveBlur position="bottom" height="{bottomInset + 32}px" />
          </div>
        {/if}
      </div>

      {#if convo.current !== undefined && conversationId !== undefined}
        <div class="absolute right-4 top-3 z-20">
          <ShareConversationPopover {conversationId} onLeft={() => goto(resolve("/agents"))} />
        </div>
      {/if}

      {#if convo.current?.copiedFromId != null}
        <div class="absolute left-4 top-3 z-20">
          <CopiedFromChip copiedFromId={convo.current.copiedFromId} />
        </div>
      {/if}
    </div>

    <div
      class="pointer-events-none absolute left-0 right-0 z-10 flex justify-center transition-transform duration-200 ease-out"
      style:bottom="{bottomInset + SCROLL_BUTTON_GAP_PX}px"
      style:transform="translateY(-{errorCardOffset}px)"
    >
      <div class="pointer-events-auto">
        <ScrollButton
          {awayFromBottom}
          generating={generation.isGenerating}
          onclick={() => listController?.scrollToEnd()}
          class="bg-opacity-50 shadow-sm backdrop-blur-xl backdrop-saturate-150 border-opacity-75 dark:backdrop-brightness-50"
        />
      </div>
    </div>

    {#if transportError}
      <div
        bind:clientHeight={errorCardHeight}
        class="absolute left-0 right-0 z-10 px-3 md:px-5"
        style:bottom="{bottomInset}px"
        transition:fade={{ duration: 150 }}
      >
        <div class="bg-background/80 mx-auto max-w-3xl rounded-2xl backdrop-blur-xl">
          <AgentErrorCard data={transportError} onRetry={session.retryTransport} class="my-0" />
        </div>
      </div>
    {/if}

    <PromptInput
      {generation}
      onModelChange={session.setModelOverrides}
      chatId={conversationId}
      {composerSend}
      chat={session.chat}
      messagesFromZero={uiMessages}
      {modelId}
      {modelVendor}
      runningTriggeredByOther={generation.isGenerating && !runTriggeredByMe}
      isShared={isGuestConversation}
      turnStartedByMe={runTriggeredByMe}
      conversationReady={conversationId === undefined || convo.current !== undefined}
      bind:bottomInset
    />
  {/if}
</main>
