import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { watch } from "runed";
import { onDestroy, untrack } from "svelte";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import {
  chatSkeletons,
  createComposerSend,
  useConversationQueue,
  useGenerationControl,
  useMessageFeedback,
  useTurnRewrite,
} from "$lib/components/agents/hooks";
import { getTurnPhase, isCompactionPending, toCompactionRow } from "$lib/components/agents/model";
import { ConversationTurns } from "$lib/components/agents/turns";
import { useConversationDevtools } from "./conversationDevtools.svelte";
import { resolveConversationId } from "./conversationIdentity";
import { ConversationReconnect } from "./conversationReconnect.svelte";
import { ConversationRecord } from "./conversationRecord.svelte";
import { ConversationSession, type ConversationSessionDeps } from "./conversationSession.svelte";
import { ConversationTransportState } from "./conversationTransportState.svelte";
import { DraftSharing } from "./draftSharing.svelte";
import { latestResumeTarget, resumeTargets } from "./rootEvents";
import { useTranscriptUpgrade } from "./transcriptUpgrade.svelte";

interface ConversationCoreInputs {
  id: () => string | undefined;
  resetToken: () => number;
  onSessionReset: () => void;
  onScrollToEnd: () => void;
}

export class ConversationCore {
  readonly #inputs: ConversationCoreInputs;
  readonly #sessionDeps: ConversationSessionDeps = {
    modelId: () => this.#record.modelId,
    modelVendor: () => this.#record.modelVendor,
    modelReasoningEffort: () => this.#record.modelReasoningEffort,
    analyticsSessionId: currentAnalyticsSessionId,
    resumeSeed: () =>
      this.#record.rootsSettled ? chatSkeletons(this.#record.rootEvents) : undefined,
    resumeTarget: () => latestResumeTarget(this.#record.rootEvents),
    ongoingStreamId: () => this.#record.ongoingStreamId,
    trailingReplyLanded: () => this.#transportState.trailingReplyLanded,
    continueReply: (assistantMessageId) => {
      void this.#turnRewrite.continueReply(assistantMessageId);
    },
  };
  #session: ConversationSession;
  readonly #conversationId;
  readonly #record;
  readonly #conversationMissing;
  readonly #reconnect;
  readonly #generation;
  readonly #composerSend;
  readonly #queue;
  readonly #feedbackApi;
  readonly #transportState;
  readonly #turns;
  readonly #turnPhase;
  readonly #turnSettled;
  readonly #isCompactionPending;
  readonly #turnRewrite;
  readonly #draftSharing;
  #composerFiller: ((text: string) => void) | null = null;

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

    this.#record = new ConversationRecord({
      conversationId: () => this.#conversationId,
      session: () => this.#session,
    });

    untrack(() => {
      this.#session.chat.messages = chatSkeletons(this.#record.rootEvents);
    });

    watch.pre(
      [() => this.#inputs.id(), () => this.#inputs.resetToken()],
      ([nextId, nextToken]) => {
        if (nextToken === this.#session.resetToken && this.#session.matches(nextId)) {
          this.#session.routeId = nextId;
          return;
        }

        const seedMessages =
          nextId === undefined || !this.#record.rootsSettled
            ? []
            : chatSkeletons(this.#record.rootEvents);
        this.#inputs.onSessionReset();
        this.#session.dispose();
        this.#session = this.#createSession(nextId, nextToken, seedMessages);
      },
      { lazy: true },
    );

    this.#reconnect = new ConversationReconnect({
      session: () => this.#session,
      ongoingStreamId: () => this.#record.ongoingStreamId,
      isStopping: () => this.#generation.isStopping,
    });

    this.#generation = useGenerationControl(() => ({
      chat: this.#session.chat,
      stopLocal: () => this.#session.stopReading(),
      conversationId: this.#conversationId,
      ongoingStreamId: this.#record.ongoingStreamId,
      isPendingGeneration: this.#record.isPendingGeneration,
    }));

    this.#queue = useConversationQueue(() => ({
      conversationId: this.#conversationId,
      conversationType: this.#record.conversationType,
      generation: this.#generation,
      modelId: this.#record.modelId,
      modelVendor: this.#record.modelVendor,
      modelReasoningEffort: this.#record.modelReasoningEffort,
    }));

    this.#draftSharing = new DraftSharing({
      conversationId: () => this.#conversationId,
      draftId: () => this.#session.chat.id,
    });

    this.#composerSend = createComposerSend(() => ({
      chat: this.#session.chat,
      chatId: this.#conversationId,
      conversationType: this.#record.conversationType,
      generation: this.#generation,
      isCompacting: this.#record.isCompacting,
      turnPhase: () => this.#turnPhase,
      hasHistory: this.#record.hasUncompactedHistory,
      modelId: this.#record.modelId,
      modelVendor: this.#record.modelVendor,
      modelReasoningEffort: this.#record.modelReasoningEffort,
      lastQueuedPosition: this.#queue.lastPosition,
      autoShare: this.#draftSharing.intent,
      onConversationCreated: this.#session.handleConversationCreated,
      onConversationCreateFailed: this.#session.handleConversationCreateFailed,
      onGenerationQueued: this.#session.handleGenerationQueued,
      onGenerationRejected: this.#session.handleGenerationRejected,
      onScrollToEnd: this.#inputs.onScrollToEnd,
    }));

    this.#conversationMissing = $derived(
      this.#inputs.id() !== undefined &&
        this.#record.convo.notFound &&
        !this.#record.convo.stale &&
        !this.#composerSend.hasPendingConversation(this.#inputs.id() ?? ""),
    );

    $effect(() => this.#composerSend.reconcile(this.#record.rootEvents));

    useTranscriptUpgrade({
      conversationId: () => this.#conversationId,
      rootEvents: () => this.#record.rootEvents,
      settled: () => this.#record.rootsSettled,
    });

    this.#feedbackApi = useMessageFeedback(() => this.#conversationId);

    this.#transportState = new ConversationTransportState({
      session: () => this.#session,
      rootEvents: () => this.#record.rootEvents,
      ongoingStreamId: () => this.#record.ongoingStreamId,
      hasExhaustedReconnects: () => this.#reconnect.hasExhaustedReconnects,
    });

    this.#turns = new ConversationTurns({
      conversationId: () => this.#conversationId,
      rootEvents: () => this.#record.rootEvents,
      live: () => this.#session.live,
      chatStatus: () => this.#session.chat.status,
      turnSettled: () => this.#turnSettled,
      isCompactionPending: () => this.#isCompactionPending,
      pendingMessages: () => this.#composerSend.pendingMessages,
    });

    this.#turnPhase = $derived(
      getTurnPhase({
        status: this.#session.chat.status,
        ongoingStreamId: this.#record.ongoingStreamId,
        isPendingGeneration: this.#record.isPendingGeneration,
        hasExhaustedReconnects: this.#reconnect.hasExhaustedReconnects,
        isStopping: this.#generation.isStopping,
        isAwaitingUser: this.#turns.isAwaitingUser,
        isCompacting: this.#record.isCompacting,
      }),
    );
    this.#turnSettled = $derived(this.#turnPhase === "settled");
    this.#isCompactionPending = $derived(
      this.#turnPhase === "working" &&
        this.#record.rootEvents.some((event) => isCompactionPending(toCompactionRow(event))),
    );

    this.#turnRewrite = useTurnRewrite(() => ({
      chat: this.#session.chat,
      conversationId: this.#conversationId,
      regenerateSupported: this.#record.capabilities.regenerate,
      latestTurnCompacted: this.#record.latestTurnCompacted,
      turnSettled: this.#turnSettled,
      rootEvents: this.#record.rootEvents,
      onGenerationQueued: () => this.#session.handleGenerationQueued(),
      onGenerationRejected: (error) => this.#session.handleGenerationRejected(error),
    }));

    $effect.pre(() => {
      const { live } = this.#session;

      for (const { messageId, persisted } of resumeTargets(this.#record.rootEvents)) {
        live.setPersisted(messageId, persisted);
      }
    });

    useConversationDevtools(this);
    onDestroy(() => {
      this.#session.dispose();
      this.#turns.dispose();
    });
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
    return this.#record.convo;
  }

  get conversationMissing() {
    return this.#conversationMissing;
  }

  get conversationReady() {
    return this.#record.conversationReady;
  }

  get conversationConfirmed() {
    return this.#record.conversationConfirmed;
  }

  get conversationType() {
    return this.#record.conversationType;
  }

  get agentLocked() {
    return this.#record.agentLocked;
  }

  get capabilities() {
    return this.#record.capabilities;
  }

  get modelId() {
    return this.#record.modelId;
  }

  get modelVendor() {
    return this.#record.modelVendor;
  }

  get ongoingStreamId() {
    return this.#record.ongoingStreamId;
  }

  get isCompacting() {
    return this.#record.isCompacting;
  }

  get isCompactionPending() {
    return this.#isCompactionPending;
  }

  get latestTurnCompacted() {
    return this.#record.latestTurnCompacted;
  }

  get hasMultipleParticipants() {
    return this.#record.hasMultipleParticipants;
  }

  get runTriggeredByMe() {
    return this.#record.runTriggeredByMe;
  }

  get isGuestConversation() {
    return this.#record.isGuestConversation;
  }

  get reactionsEnabled() {
    return this.#record.reactionsEnabled;
  }

  get canWrite() {
    return this.#record.canWrite;
  }

  get draftSharing() {
    return this.#draftSharing;
  }

  get selfAuthor() {
    return this.#record.selfAuthor;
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
    return this.#record.todos;
  }

  get queuePausedAt() {
    return this.#record.queuePausedAt;
  }

  get hasError() {
    return this.#record.hasError;
  }

  get feedbackApi() {
    return this.#feedbackApi;
  }

  get transportError() {
    return this.#transportState.transportError;
  }

  get transportRetryable() {
    return this.#transportState.transportRetryable;
  }

  get turns() {
    return this.#turns;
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
