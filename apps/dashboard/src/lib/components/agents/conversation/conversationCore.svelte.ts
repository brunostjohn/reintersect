import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { getInitialAgentConversationEventPageQuery, queries } from "@reintersect/zero";
import { hasSharePermission } from "@reintersect/zero/helpers";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { watch } from "runed";
import { onDestroy, untrack } from "svelte";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { agentDevtoolsSeam } from "$lib/components/agents/devtools";
import {
  createComposerSend,
  useConversationQueue,
  useGenerationControl,
  useMessageFeedback,
  useTurnRewrite,
} from "$lib/components/agents/hooks";
import {
  conversationMessageMeta,
  getTurnPhase,
  hasUncompactedHistory,
  isCompactionInFlight,
  isCompactionPending,
  isConversationPendingGeneration,
  isLatestTurnCompacted,
  isRunTriggeredByMe,
  type MessageAuthor,
  toAgentRows,
  toCompactionRow,
  todosFromConversationRow,
} from "$lib/components/agents/model";
import { conversationHasShares } from "$lib/components/agents/rows";
import { useStreamTailRecorder } from "$lib/components/agents/stream";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useAgentNoun } from "$lib/preferences";
import { dev } from "$lib/utils";
import { useConversationDevtools } from "./conversationDevtools.svelte";
import { resolveConversationId } from "./conversationIdentity";
import { ConversationReconnect } from "./conversationReconnect.svelte";
import { ConversationSession, type ConversationSessionDeps } from "./conversationSession.svelte";
import { ConversationTail } from "./conversationTail.svelte";
import {
  hasLandedReply,
  resolveLostConnectionError,
  resolveTransportError,
  resolveVisibleChatError,
} from "./transportError";

interface ConversationCoreInputs {
  id: () => string | undefined;
  resetToken: () => number;
  onSessionReset: () => void;
  onScrollToEnd: () => void;
}

export class ConversationCore {
  readonly #inputs: ConversationCoreInputs;
  readonly #auth = useAuthContext();
  readonly #agentNoun = useAgentNoun();
  readonly #sessionDeps: ConversationSessionDeps = {
    modelId: () => this.#modelId,
    modelVendor: () => this.#modelVendor,
    modelReasoningEffort: () => this.#modelReasoningEffort,
    analyticsSessionId: currentAnalyticsSessionId,
    resumeSeed: () => this.#zeroSeed(),
    ongoingStreamId: () => this.#ongoingStreamId,
    trailingReplyLanded: () => this.#trailingReplyLanded,
    continueReply: (assistantMessageId) => {
      void this.#turnRewrite.continueReply(assistantMessageId);
    },
  };
  #session: ConversationSession;
  readonly #conversationId;
  readonly #convo;
  readonly #messages;
  readonly #newestEvents;
  readonly #uiMessages;
  readonly #messageMeta;
  readonly #conversationMissing;
  readonly #conversationReady;
  readonly #conversationConfirmed;
  readonly #devForcedModel;
  readonly #modelId;
  readonly #modelVendor;
  readonly #modelReasoningEffort;
  readonly #ongoingStreamId;
  readonly #generationRequestedAt;
  readonly #isPendingGeneration;
  readonly #isCompacting;
  readonly #isCompactionPending;
  readonly #latestTurnCompacted;
  readonly #hasUncompactedHistory;
  readonly #hasMultipleParticipants;
  readonly #generationRequestedById;
  readonly #runTriggeredByMe;
  readonly #isGuestConversation;
  readonly #reactionsEnabled;
  readonly #canWrite;
  readonly #selfPerson;
  readonly #selfAuthor = $derived.by((): MessageAuthor | undefined => {
    if (!this.#hasMultipleParticipants) return undefined;

    const user = this.#selfPerson.current?.user;

    if (user === undefined) return undefined;

    return {
      memberId: this.#auth.memberId,
      firstName: user.firstName,
      lastName: user.lastName,
      image: user.image,
    };
  });
  readonly #reconnect;
  readonly #generation;
  readonly #composerSend;
  readonly #queue;
  readonly #todos;
  readonly #queuePausedAt;
  readonly #hasError;
  readonly #feedbackApi;
  readonly #lostConnectionError;
  readonly #devSimulatedError;
  readonly #trailingReplyLanded;
  readonly #errorFollowsLandedReply;
  readonly #transportRetryable;
  readonly #transportError;
  readonly #tail;
  readonly #turnPhase;
  readonly #turnSettled;
  readonly #turnRewrite;
  #composerFiller: ((text: string) => void) | null = null;

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: reactive declaration sequence, not control flow
  constructor(inputs: ConversationCoreInputs) {
    this.#inputs = inputs;

    // svelte-ignore state_referenced_locally
    this.#session = $state.raw(
      this.#createSession(this.#inputs.id(), this.#inputs.resetToken(), []),
    );

    this.#conversationId = $derived(
      resolveConversationId({
        routeId: this.#session.routeId,
        createdConversationId: this.#session.createdConversationId,
        id: this.#inputs.id(),
      }),
    );

    this.#convo = useZeroQuery(() =>
      this.#conversationId === undefined
        ? undefined
        : queries.ai.conversation({ id: this.#conversationId }),
    );
    this.#messages = useZeroQuery(
      () =>
        this.#conversationId === undefined
          ? undefined
          : getInitialAgentConversationEventPageQuery({ conversationId: this.#conversationId }),
      () => ({ ttl: "5m" }),
    );
    this.#newestEvents = $derived((this.#messages.current ?? []).toReversed());
    this.#uiMessages = $derived(toAgentRows(this.#newestEvents).map((row) => row.message));
    this.#messageMeta = $derived(conversationMessageMeta(this.#newestEvents));
    this.#conversationReady = $derived(
      this.#convo.current !== undefined && this.#convo.current.id === this.#conversationId,
    );
    this.#conversationConfirmed = $derived(
      this.#convo.complete &&
        this.#convo.current !== undefined &&
        this.#convo.current.id === this.#conversationId,
    );

    untrack(() => {
      this.#session.chat.messages = $state.snapshot(this.#uiMessages) as AgentUIMessage[];
    });

    watch.pre(
      [() => this.#inputs.id(), () => this.#inputs.resetToken()],
      ([nextId, nextToken]) => {
        if (nextToken === this.#session.resetToken && this.#session.matches(nextId)) {
          this.#session.routeId = nextId;
          return;
        }

        const seedMessages =
          nextId === undefined || this.#messages.stale
            ? []
            : ($state.snapshot(this.#uiMessages) as AgentUIMessage[]);
        this.#inputs.onSessionReset();
        this.#session.dispose();
        this.#session = this.#createSession(nextId, nextToken, seedMessages);
      },
      { lazy: true },
    );

    this.#devForcedModel = $derived(dev ? (agentDevtoolsSeam.store?.forcedModel ?? null) : null);

    this.#modelId = $derived(
      this.#session.modelIdOverride ??
        this.#convo.current?.modelId ??
        this.#devForcedModel?.modelId,
    );
    this.#modelVendor = $derived(
      this.#session.modelVendorOverride ??
        this.#convo.current?.modelProvider ??
        this.#devForcedModel?.vendor,
    );
    this.#modelReasoningEffort = $derived(
      this.#session.hasModelReasoningEffortOverride
        ? this.#session.modelReasoningEffortOverride
        : (this.#convo.current?.reasoningEffort ?? undefined),
    );

    this.#ongoingStreamId = $derived.by(() => {
      const conversation = this.#convo.current;
      return conversation !== undefined && conversation.id === this.#conversationId
        ? (conversation.ongoingStreamId ?? null)
        : null;
    });
    this.#generationRequestedAt = $derived(this.#convo.current?.generationRequestedAt ?? null);
    this.#isPendingGeneration = $derived(
      isConversationPendingGeneration({
        ongoingStreamId: this.#ongoingStreamId,
        generationRequestedAt: this.#generationRequestedAt,
      }),
    );

    this.#isCompacting = $derived(
      this.#newestEvents.some((event) => isCompactionInFlight(toCompactionRow(event))),
    );
    this.#latestTurnCompacted = $derived(isLatestTurnCompacted(this.#newestEvents));
    this.#hasUncompactedHistory = $derived(hasUncompactedHistory(this.#newestEvents));

    this.#hasMultipleParticipants = $derived(this.#convo.current?.hasMultipleParticipants ?? false);
    this.#generationRequestedById = $derived(this.#convo.current?.generationRequestedById ?? null);
    this.#runTriggeredByMe = $derived(
      isRunTriggeredByMe({
        conversationOwnerId: this.#convo.current?.memberId,
        generationRequestedById: this.#generationRequestedById,
        myMemberId: this.#auth.memberId,
      }),
    );
    this.#isGuestConversation = $derived(
      this.#convo.current !== undefined && this.#convo.current.memberId !== this.#auth.memberId,
    );
    this.#reactionsEnabled = $derived(
      this.#convo.current !== undefined && conversationHasShares(this.#convo.current),
    );
    this.#canWrite = $derived.by(() => {
      const conversation = this.#convo.current;
      const { memberId } = this.#auth;
      if (!this.#conversationReady || conversation === undefined) return false;
      if (conversation.memberId === memberId) return true;

      return (
        conversation.sharedWithMembers.some(
          (share) =>
            share.memberId === memberId && hasSharePermission(share.permission, "readWrite"),
        ) ||
        conversation.sharedWithCircles.some((share) =>
          hasSharePermission(share.permission, "readWrite"),
        )
      );
    });

    this.#selfPerson = useZeroQuery(() => queries.people.meMember());

    this.#reconnect = new ConversationReconnect({
      session: () => this.#session,
      ongoingStreamId: () => this.#ongoingStreamId,
      isStopping: () => this.#generation.isStopping,
    });

    this.#generation = useGenerationControl(() => ({
      chat: this.#session.chat,
      stopLocal: () => this.#session.stopReading(),
      conversationId: this.#conversationId,
      ongoingStreamId: this.#ongoingStreamId,
      isPendingGeneration: this.#isPendingGeneration,
    }));

    this.#queue = useConversationQueue(() => ({
      conversationId: this.#conversationId,
      generation: this.#generation,
      modelId: this.#modelId,
      modelVendor: this.#modelVendor,
      modelReasoningEffort: this.#modelReasoningEffort,
    }));
    this.#todos = $derived(todosFromConversationRow(this.#convo.current));
    this.#queuePausedAt = $derived(this.#convo.current?.queuePausedAt ?? null);
    this.#hasError = $derived(this.#convo.current?.hasError ?? false);

    this.#composerSend = createComposerSend(() => ({
      chat: this.#session.chat,
      chatId: this.#conversationId,
      generation: this.#generation,
      isCompacting: this.#isCompacting,
      turnPhase: () => this.#turnPhase,
      hasHistory: this.#hasUncompactedHistory,
      modelId: this.#modelId,
      modelVendor: this.#modelVendor,
      modelReasoningEffort: this.#modelReasoningEffort,
      lastQueuedPosition: this.#queue.lastPosition,
      onConversationCreated: this.#session.handleConversationCreated,
      onConversationCreateFailed: this.#session.handleConversationCreateFailed,
      onGenerationQueued: this.#session.handleGenerationQueued,
      onGenerationRejected: this.#session.handleGenerationRejected,
      onScrollToEnd: this.#inputs.onScrollToEnd,
    }));

    this.#conversationMissing = $derived(
      this.#inputs.id() !== undefined &&
        this.#convo.notFound &&
        !this.#convo.stale &&
        !this.#composerSend.hasPendingConversation(this.#inputs.id() ?? ""),
    );

    $effect(() => this.#composerSend.reconcile(this.#newestEvents));

    this.#feedbackApi = useMessageFeedback(() => this.#conversationId);

    this.#lostConnectionError = $derived(
      resolveLostConnectionError({
        hasExhaustedReconnects: this.#reconnect.hasExhaustedReconnects,
        agentNoun: this.#agentNoun.lower,
      }),
    );

    this.#devSimulatedError = $derived(
      dev ? (agentDevtoolsSeam.store?.simulatedError ?? null) : null,
    );

    this.#trailingReplyLanded = $derived(
      hasLandedReply({
        trailing: this.#session.chat.messages.at(-1),
        uiMessages: this.#uiMessages,
      }),
    );
    this.#errorFollowsLandedReply = $derived(
      this.#session.lastRequest === "resume" && this.#trailingReplyLanded,
    );
    this.#transportRetryable = $derived(
      this.#ongoingStreamId !== null ||
        this.#session.chat.messages.at(-1)?.role !== "assistant" ||
        !this.#trailingReplyLanded,
    );

    $effect(() => {
      if (this.#session.chat.error === undefined) return;
      if (this.#ongoingStreamId !== null || !this.#errorFollowsLandedReply) return;

      this.#session.chat.clearError();
    });

    this.#transportError = $derived(
      resolveTransportError({
        devSimulatedError: this.#devSimulatedError,
        sendRejection: this.#session.sendRejection,
        lostConnectionError: this.#lostConnectionError,
        chatError: resolveVisibleChatError({
          chatError: this.#session.chat.error,
          ongoingStreamId: this.#ongoingStreamId,
          hasExhaustedReconnects: this.#reconnect.hasExhaustedReconnects,
          errorFollowsLandedReply: this.#errorFollowsLandedReply,
        }),
        agentNoun: this.#agentNoun.lower,
      }),
    );

    useStreamTailRecorder(() => ({
      conversationId: this.#conversationId,
      streamId: this.#conversationReady ? this.#ongoingStreamId : undefined,
      chat: this.#session.chat,
    }));

    this.#tail = new ConversationTail({
      pendingMessages: () => this.#composerSend.pendingMessages,
      session: () => this.#session,
      uiMessages: () => this.#uiMessages,
      conversationId: () => this.#conversationId,
      ongoingStreamId: () => this.#ongoingStreamId,
    });

    this.#turnPhase = $derived(
      getTurnPhase({
        status: this.#session.chat.status,
        ongoingStreamId: this.#ongoingStreamId,
        isPendingGeneration: this.#isPendingGeneration,
        hasExhaustedReconnects: this.#reconnect.hasExhaustedReconnects,
        isStopping: this.#generation.isStopping,
        isAwaitingUser: this.#tail.isAwaitingUser,
        isCompacting: this.#isCompacting,
      }),
    );
    this.#turnSettled = $derived(this.#turnPhase === "settled");
    this.#isCompactionPending = $derived(
      this.#turnPhase === "working" &&
        this.#newestEvents.some((event) => isCompactionPending(toCompactionRow(event))),
    );

    this.#turnRewrite = useTurnRewrite(() => ({
      chat: this.#session.chat,
      conversationId: this.#conversationId,
      latestTurnCompacted: this.#latestTurnCompacted,
      messageMeta: this.#messageMeta,
      turnSettled: this.#turnSettled,
      uiMessages: this.#uiMessages,
      onGenerationQueued: () => this.#session.handleGenerationQueued(),
      onGenerationRejected: (error) => this.#session.handleGenerationRejected(error),
    }));

    useConversationDevtools(this);
    onDestroy(() => this.#session.dispose());
  }

  #zeroSeed() {
    if (this.#messages.current === undefined || this.#messages.stale) return undefined;

    const seed = $state.snapshot(this.#uiMessages) as AgentUIMessage[];
    const trailing = seed.at(-1);
    const startedAt = trailing?.metadata?.timing?.startedAt;

    if (this.#ongoingStreamId === null || trailing?.role !== "assistant") return seed;
    if (startedAt === undefined || hasLandedReply({ trailing, uiMessages: [] })) return seed;

    return [...seed.slice(0, -1), assistantPlaceholderMessage(trailing.id, startedAt)];
  }

  #createSession(nextId: string | undefined, nextToken: number, seedMessages: AgentUIMessage[]) {
    return new ConversationSession({
      id: nextId,
      resetToken: nextToken,
      seedMessages,
      deps: this.#sessionDeps,
    });
  }

  registerComposerFiller(filler: (text: string) => void) {
    this.#composerFiller = filler;

    return () => {
      if (this.#composerFiller === filler) this.#composerFiller = null;
    };
  }

  fillComposer(text: string) {
    this.#composerFiller?.(text);
  }

  get session() {
    return this.#session;
  }

  get conversationId() {
    return this.#conversationId;
  }

  get convo() {
    return this.#convo;
  }

  get uiMessages() {
    return this.#uiMessages;
  }

  get conversationMissing() {
    return this.#conversationMissing;
  }

  get conversationReady() {
    return this.#conversationReady;
  }

  get conversationConfirmed() {
    return this.#conversationConfirmed;
  }

  get modelId() {
    return this.#modelId;
  }

  get modelVendor() {
    return this.#modelVendor;
  }

  get ongoingStreamId() {
    return this.#ongoingStreamId;
  }

  get isCompacting() {
    return this.#isCompacting;
  }

  get isCompactionPending() {
    return this.#isCompactionPending;
  }

  get latestTurnCompacted() {
    return this.#latestTurnCompacted;
  }

  get hasMultipleParticipants() {
    return this.#hasMultipleParticipants;
  }

  get runTriggeredByMe() {
    return this.#runTriggeredByMe;
  }

  get isGuestConversation() {
    return this.#isGuestConversation;
  }

  get reactionsEnabled() {
    return this.#reactionsEnabled;
  }

  get canWrite() {
    return this.#canWrite;
  }

  get selfAuthor() {
    return this.#selfAuthor;
  }

  get reconnect() {
    return this.#reconnect;
  }

  get generation() {
    return this.#generation;
  }

  get composerSend() {
    return this.#composerSend;
  }

  get queue() {
    return this.#queue;
  }

  get todos() {
    return this.#todos;
  }

  get queuePausedAt() {
    return this.#queuePausedAt;
  }

  get hasError() {
    return this.#hasError;
  }

  get feedbackApi() {
    return this.#feedbackApi;
  }

  get transportError() {
    return this.#transportError;
  }

  get transportRetryable() {
    return this.#transportRetryable;
  }

  get tail() {
    return this.#tail;
  }

  get turnPhase() {
    return this.#turnPhase;
  }

  get turnSettled() {
    return this.#turnSettled;
  }

  get turnRewrite() {
    return this.#turnRewrite;
  }
}
