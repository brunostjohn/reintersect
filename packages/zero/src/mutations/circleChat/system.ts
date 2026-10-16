import type { PlacementLogContext } from "#mutations/circleChat/types";
import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockCirclePost, lockCirclePosts, lockSystemCircle } from "#mutations/circleChat/access";
import { applyCardUpdate, recordAgreement } from "#mutations/circleChat/cards";
import { circleMessages } from "#mutations/circleChat/groups";
import { recordPhaseChange } from "#mutations/circleChat/phase";
import {
  ApplyStructuringArgsSchema,
  AttachCallTopicsArgsSchema,
  newConversationKey,
  PostProactiveArgsSchema,
  ProposeStatusesArgsSchema,
} from "#mutations/circleChat/schemas";
import {
  createMachineConversation,
  liveConversationIds,
  placeTarget,
  selectCurrentPlacements,
} from "#mutations/circleChat/structuring";
import { insertStreamEntry } from "#mutations/circleChat/surface";
import {
  adjustLockedPostCounters,
  advanceReplyActivity,
  insertReplyEventRows,
} from "#mutations/comment.utils";

export const circleChatSystemMutators = {
  applyStructuring: defineEffectMutator(
    ApplyStructuringArgsSchema,
    Effect.fn("circleChat.applyStructuring")(function* ({
      args: { teamId, requestKey, newConversations, placements, cardUpdates, phaseChanges },
    }) {
      const tx = yield* TransactionService;

      const team = yield* lockSystemCircle(teamId);

      if (team.kind !== "chat") {
        return {
          movedIds: [],
          skipped: [],
          staleIds: [],
          createdPostIds: [],
          cardsUpdated: 0,
          phasesChanged: 0,
        };
      }

      const log: PlacementLogContext = {
        source: "structurer",
        requestKey,
        actorId: null,
        correctionId: null,
      };
      const messages = yield* tx.run(
        circleMessages(teamId).where(
          "id",
          "IN",
          Array.map(placements, ({ messageId }) => messageId),
        ),
      );
      const current = yield* selectCurrentPlacements({ teamId, placements, messages, log });
      const targets = Array.dedupe(
        Array.map(current.placements, ({ conversation }) => conversation),
      );
      const liveTargets = yield* liveConversationIds(teamId, targets);

      yield* lockCirclePosts(teamId, [
        ...Array.filterMap(messages, (message) => Option.fromNullable(message.postId)),
        ...liveTargets,
      ]);

      const placed = yield* Effect.forEach(targets, (target) =>
        placeTarget({
          teamId,
          target,
          messageIds: pipe(
            current.placements,
            Array.filter(({ conversation }) => conversation === target),
            Array.map(({ messageId }) => messageId),
          ),
          newConversations,
          liveTargets,
          log,
        }),
      );
      const cardResults = yield* Effect.forEach(cardUpdates, (update) =>
        applyCardUpdate({ teamId, update }),
      );
      const agreements = Array.getSomes(Array.map(cardResults, ({ agreement }) => agreement));
      const circleCards = yield* tx.run(
        builder.conversationCard
          .where("teamId", "=", teamId)
          .where(
            "id",
            "IN",
            Array.map(phaseChanges, ({ postId }) => postId),
          )
          .whereExists("post", (post) => post.where("mergedIntoPostId", "IS", null)),
      );
      const circleCardIds = HashSet.fromIterable(Array.map(circleCards, ({ id }) => id));
      const circlePhaseChanges = Array.filter(phaseChanges, ({ postId }) =>
        HashSet.has(circleCardIds, postId),
      );
      const phaseOutcomes = yield* Effect.forEach(circlePhaseChanges, (change) =>
        recordPhaseChange({
          postId: change.postId,
          toPhase: change.phase,
          circleStatusId: change.circleStatusId,
          source: "machine",
          cause: change.cause,
          actorMemberId: null,
          changeId: change.changeId,
          evidenceAt: change.evidenceAt,
          why: change.why,
          whyMessageId: change.whyMessageId,
          evidenceMessageIds: change.evidenceMessageIds,
          waitingOnMemberIds: change.waitingOnMemberIds,
          waitingOnRoom: change.waitingOnRoom,
          provenance: change.provenance,
          agreesAnew: Array.some(agreements, ({ postId }) => postId === change.postId),
        }).pipe(Effect.map((outcome) => [change.postId, outcome] as const)),
      );

      yield* Effect.forEach(
        agreements,
        (agreement) =>
          recordAgreement({
            agreement,
            phaseChange: Option.map(
              Array.findFirst(phaseOutcomes, ([postId]) => postId === agreement.postId),
              ([, outcome]) => outcome,
            ),
          }),
        { discard: true },
      );

      const createdPostIds = pipe(
        placed,
        Array.filterMap(({ toPostId }) => Option.fromNullable(toPostId)),
        Array.filter((postId) =>
          Array.some(newConversations, (conversation) => conversation.postId === postId),
        ),
      );

      return {
        movedIds: Array.flatMap(placed, ({ movedIds }) => movedIds),
        skipped: Array.flatMap(placed, ({ skipped }) => skipped),
        staleIds: [...current.staleIds, ...Array.flatMap(placed, ({ staleIds }) => staleIds)],
        createdPostIds,
        cardsUpdated: Array.filter(cardResults, ({ applied }) => applied).length,
        phasesChanged: Array.filter(phaseOutcomes, ([, { applied }]) => applied).length,
      };
    }),
  ),
  attachCallTopics: defineEffectMutator(
    AttachCallTopicsArgsSchema,
    Effect.fn("circleChat.attachCallTopics")(function* ({
      args: { teamId, callId, newConversations, topics },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockSystemCircle(teamId);
      yield* tx
        .run(builder.call.where("id", "=", callId).where("teamId", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const liveTargets = yield* liveConversationIds(
        teamId,
        Array.map(topics, ({ conversation }) => conversation),
      );
      const attachable = Array.filter(
        topics,
        ({ conversation }) =>
          HashSet.has(liveTargets, conversation) || newConversationKey(conversation) !== undefined,
      );

      yield* lockCirclePosts(teamId, Array.fromIterable(liveTargets));

      const created = yield* Effect.forEach(
        Array.dedupe(
          Array.filterMap(attachable, ({ conversation }) =>
            Option.fromNullable(newConversationKey(conversation)),
          ),
        ),
        (key) =>
          createMachineConversation({ teamId, key, newConversations, createdAt: now }).pipe(
            Effect.map((postId) => [key, postId] as const),
          ),
      );
      const attached = yield* Effect.forEach(
        attachable,
        Effect.fn("circleChat.attachCallTopic")(function* ({ index, conversation, eventId }) {
          const key = newConversationKey(conversation);
          const postId = pipe(
            Array.findFirst(created, ([createdKey]) => createdKey === key),
            Option.match({
              onNone: () => conversation,
              onSome: ([, createdPostId]) => createdPostId,
            }),
          );
          const existing = yield* tx.run(
            builder.teamMessageBoardPostEvent
              .where("rootPostId", "=", postId)
              .where("callId", "=", callId)
              .where("callTopicIndex", "=", index)
              .one(),
          );

          if (existing !== undefined) return Option.none<string>();

          yield* tx.mutate.teamMessageBoardPostEvent.insert({
            id: eventId,
            kind: "callTopic",
            rootPostId: postId,
            parentId: null,
            sortPath: eventId,
            callId,
            callTopicIndex: index,
          });
          yield* adjustLockedPostCounters({ postId, commentDelta: 0, eventDelta: 1 });
          yield* tx.mutate.teamMessageBoardPost.update({ id: postId, updatedAt: now });

          return Option.some(postId);
        }),
      );

      return {
        attachedPostIds: Array.dedupe(Array.getSomes(attached)),
        createdPostIds: Array.map(created, ([, postId]) => postId),
      };
    }),
  ),
  postProactive: defineEffectMutator(
    PostProactiveArgsSchema,
    Effect.fn("circleChat.postProactive")(function* ({
      args: {
        teamId,
        proactiveId,
        messageId,
        entryId,
        createdAt,
        content,
        kind,
        postId,
        decisionId,
        relatedPostId,
        citations,
      },
    }) {
      const tx = yield* TransactionService;

      const team = yield* lockSystemCircle(teamId);
      const post = yield* Effect.transposeMapOption(Option.fromNullable(postId), (id) =>
        lockCirclePost(teamId, id),
      );
      const stampedEntryId = clampSortPath({
        candidate: entryId,
        lastSortPath: team.latestStreamEntryId ?? null,
        nowMs: createdAt,
      });

      yield* Option.match(post, {
        onNone: () =>
          tx.mutate.teamMessageBoardPostComment.insert({
            id: messageId,
            content,
            postId: null,
            teamId,
            filing: "machine",
            createdAt,
            updatedAt: createdAt,
            authorId: CIRCLE_AGENT_ACTOR_ID,
            triggeredByMemberId: null,
            internal: false,
          }),
        onSome: (filedPost) =>
          insertReplyEventRows({
            id: messageId,
            postId: filedPost.id,
            teamId,
            content,
            createdAt,
            eventId: stampedEntryId,
            authorId: CIRCLE_AGENT_ACTOR_ID,
            triggeredByMemberId: null,
            streamEntry: "byCaller",
          }).pipe(
            Effect.andThen((placement) =>
              advanceReplyActivity({
                postId: filedPost.id,
                team,
                eventId: stampedEntryId,
                mintedParent: placement.mintedParent,
              }),
            ),
          ),
      });
      yield* insertStreamEntry({
        id: stampedEntryId,
        teamId,
        kind: "message",
        messageId,
        createdAt,
      });

      const cards = yield* tx.run(
        builder.conversationCard
          .where("teamId", "=", teamId)
          .where("id", "IN", Option.toArray(Option.fromNullable(postId))),
      );
      const related = yield* Effect.transposeMapOption(Option.fromNullable(relatedPostId), (id) =>
        tx.run(
          builder.conversationCard
            .where("id", "=", id)
            .whereExists("team", (circle) => circle.where("orgId", "=", team.orgId))
            .one(),
        ),
      ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));
      const decisions = yield* tx.run(
        builder.teamMessageBoardPostDecision.where(
          "id",
          "IN",
          Option.toArray(Option.fromNullable(decisionId)),
        ),
      );
      const cardIds = HashSet.fromIterable(Array.map(cards, ({ id }) => id));
      const withCard = (id: string | null) =>
        Option.fromNullable(id).pipe(
          Option.filter((value) => HashSet.has(cardIds, value)),
          Option.getOrNull,
        );

      yield* tx.mutate.proactiveMessage.insert({
        id: proactiveId,
        teamId,
        messageId,
        kind,
        postId: withCard(postId),
        decisionId: Option.getOrNull(Option.map(Array.head(decisions), ({ id }) => id)),
        relatedPostId: Option.getOrNull(Option.map(related, ({ id }) => id)),
        citations: Array.fromIterable(citations),
        createdAt,
      });

      return { messageId, entryId: stampedEntryId };
    }),
  ),
  proposeStatuses: defineEffectMutator(
    ProposeStatusesArgsSchema,
    Effect.fn("circleChat.proposeStatuses")(function* ({
      args: { teamId, requestKey, proposals },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockSystemCircle(teamId);

      const existing = yield* tx.run(
        builder.circleStatus.where("teamId", "=", teamId).where("state", "!=", "removed"),
      );
      const takenLabels = HashSet.fromIterable(
        Array.map(existing, ({ label }) => label.toLowerCase()),
      );
      const fresh = pipe(
        proposals,
        Array.dedupeWith((left, right) => left.label.toLowerCase() === right.label.toLowerCase()),
        Array.filter(({ label }) => !HashSet.has(takenLabels, label.toLowerCase())),
      );

      yield* Effect.forEach(
        fresh,
        ({ id, phase, label, examplePostIds, position }) =>
          tx.mutate.circleStatus.insert({
            id,
            teamId,
            phase,
            label,
            proposedLabel: label,
            requestKey,
            state: "proposed",
            examplePostIds: Array.fromIterable(examplePostIds),
            position,
            createdAt: now,
            updatedAt: now,
          }),
        { discard: true },
      );

      return { proposedIds: Array.map(fresh, ({ id }) => id) };
    }),
  ),
};
