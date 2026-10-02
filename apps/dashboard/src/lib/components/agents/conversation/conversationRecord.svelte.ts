import type { ConversationSession } from "./conversationSession.svelte";
import { getAgentConversationOpenQueries, queries } from "@reintersect/zero";
import { hasSharePermission } from "@reintersect/zero/helpers";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { agentDevtoolsSeam } from "$lib/components/agents/devtools";
import {
  hasUncompactedHistory,
  isCompactionInFlight,
  isConversationPendingGeneration,
  isLatestTurnCompacted,
  isRunTriggeredByMe,
  type MessageAuthor,
  toCompactionRow,
  todosFromConversationRow,
} from "$lib/components/agents/model";
import { conversationHasShares } from "$lib/components/agents/rows";
import { useAuthContext } from "$lib/components/authGuard/context";
import { dev } from "$lib/utils";

interface ConversationRecordInputs {
  conversationId: () => string | undefined;
  session: () => ConversationSession;
}

export class ConversationRecord {
  readonly #auth = useAuthContext();
  readonly #openQueries;
  readonly #convo;
  readonly #roots;
  readonly #rootEvents;
  readonly #rootsSettled;
  readonly #conversationReady;
  readonly #conversationConfirmed;
  readonly #devForcedModel;
  readonly #modelId;
  readonly #modelVendor;
  readonly #modelReasoningEffort;
  readonly #ongoingStreamId;
  readonly #isPendingGeneration;
  readonly #isCompacting;
  readonly #latestTurnCompacted;
  readonly #hasUncompactedHistory;
  readonly #hasMultipleParticipants;
  readonly #runTriggeredByMe;
  readonly #isGuestConversation;
  readonly #reactionsEnabled;
  readonly #canWrite;
  readonly #selfPerson;
  readonly #selfAuthor;
  readonly #todos;
  readonly #queuePausedAt;
  readonly #hasError;

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: reactive declaration sequence, not control flow
  constructor({ conversationId, session }: ConversationRecordInputs) {
    this.#openQueries = $derived.by(() => {
      const id = conversationId();

      return id === undefined ? undefined : getAgentConversationOpenQueries({ conversationId: id });
    });
    this.#convo = useZeroQuery(() => this.#openQueries?.conversation);
    this.#roots = useZeroQuery(
      () => this.#openQueries?.rootMessages,
      () => ({ ttl: "5m" }),
    );
    this.#rootEvents = $derived((this.#roots.current ?? []).toReversed());
    this.#rootsSettled = $derived(this.#roots.current !== undefined && !this.#roots.stale);
    this.#conversationReady = $derived(
      this.#convo.current !== undefined && this.#convo.current.id === conversationId(),
    );
    this.#conversationConfirmed = $derived(this.#convo.complete && this.#conversationReady);

    this.#devForcedModel = $derived(dev ? (agentDevtoolsSeam.store?.forcedModel ?? null) : null);
    this.#modelId = $derived(
      session().modelIdOverride ?? this.#convo.current?.modelId ?? this.#devForcedModel?.modelId,
    );
    this.#modelVendor = $derived(
      session().modelVendorOverride ??
        this.#convo.current?.modelProvider ??
        this.#devForcedModel?.vendor,
    );
    this.#modelReasoningEffort = $derived(
      session().hasModelReasoningEffortOverride
        ? session().modelReasoningEffortOverride
        : (this.#convo.current?.reasoningEffort ?? undefined),
    );

    this.#ongoingStreamId = $derived(
      this.#conversationReady ? (this.#convo.current?.ongoingStreamId ?? null) : null,
    );
    this.#isPendingGeneration = $derived(
      isConversationPendingGeneration({
        ongoingStreamId: this.#ongoingStreamId,
        generationRequestedAt: this.#convo.current?.generationRequestedAt ?? null,
      }),
    );

    this.#isCompacting = $derived(
      this.#rootEvents.some((event) => isCompactionInFlight(toCompactionRow(event))),
    );
    this.#latestTurnCompacted = $derived(isLatestTurnCompacted(this.#rootEvents));
    this.#hasUncompactedHistory = $derived(hasUncompactedHistory(this.#rootEvents));

    this.#hasMultipleParticipants = $derived(this.#convo.current?.hasMultipleParticipants ?? false);
    this.#runTriggeredByMe = $derived(
      isRunTriggeredByMe({
        conversationOwnerId: this.#convo.current?.memberId,
        generationRequestedById: this.#convo.current?.generationRequestedById ?? null,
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
    this.#selfAuthor = $derived.by((): MessageAuthor | undefined => {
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

    this.#todos = $derived(todosFromConversationRow(this.#convo.current));
    this.#queuePausedAt = $derived(this.#convo.current?.queuePausedAt ?? null);
    this.#hasError = $derived(this.#convo.current?.hasError ?? false);
  }

  get convo() {
    return this.#convo;
  }

  get rootEvents() {
    return this.#rootEvents;
  }

  get rootsSettled() {
    return this.#rootsSettled;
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

  get modelReasoningEffort() {
    return this.#modelReasoningEffort;
  }

  get ongoingStreamId() {
    return this.#ongoingStreamId;
  }

  get isPendingGeneration() {
    return this.#isPendingGeneration;
  }

  get isCompacting() {
    return this.#isCompacting;
  }

  get latestTurnCompacted() {
    return this.#latestTurnCompacted;
  }

  get hasUncompactedHistory() {
    return this.#hasUncompactedHistory;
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

  get todos() {
    return this.#todos;
  }

  get queuePausedAt() {
    return this.#queuePausedAt;
  }

  get hasError() {
    return this.#hasError;
  }
}
