import type { ActivitySignal } from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import type { ConversationAudience } from "./conversation";
import type { MessageOccurrence } from "./messages";
import type { Placement } from "./placement";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { contextOfFacts, loadConversationAudience, snapshotOf } from "./conversation";
import { chatSnapshots, messageOccurrence } from "./messages";
import { placementFor } from "./placement";

const messageAudience = Effect.fn("activity.signals.messageAudience")(function* (
  occurrence: MessageOccurrence,
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (occurrence.subject.kind === "conversation") {
    return yield* loadConversationAudience({ postId: occurrence.subject.id, memberIds });
  }

  const team = yield* Effect.transposeMapOption(Option.fromNullable(occurrence.teamId), (id) =>
    db.team.findUnique({ where: { id }, select: { id: true, orgId: true } }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  return yield* Effect.transposeMapOption(team, ({ id, orgId }) =>
    Effect.gen(function* () {
      const facts = yield* loadActivityFacts("conversation", {
        messageId: occurrence.messageId,
        circleId: id,
      });
      const snapshots = yield* chatSnapshots({ teamId: id, memberIds });

      return {
        organizationId: orgId,
        facts,
        snapshots,
        watchingMemberIds: [],
      } satisfies ConversationAudience;
    }),
  );
});

interface MessageSignalOptions {
  readonly kind: "chat-inline-reply" | "person-mentioned-in-comment";
  readonly messageId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly occurrenceKeyOf: (occurrence: MessageOccurrence) => string;
  readonly requestIdentityOf: (occurrence: MessageOccurrence) => string;
  readonly placement: Placement;
}

const messageSignals = Effect.fn("activity.signals.message")(function* ({
  kind,
  messageId,
  memberIds,
  occurrenceKeyOf,
  requestIdentityOf,
  placement,
}: MessageSignalOptions) {
  const occurrence = yield* messageOccurrence(messageId);

  return yield* Effect.map(
    Effect.transposeMapOption(occurrence, (found) =>
      Effect.map(messageAudience(found, memberIds), (audience) =>
        Option.map(
          audience,
          (loaded): ActivitySignal => ({
            kind,
            organizationId: loaded.organizationId,
            context: contextOfFacts(loaded.facts),
            subject: found.subject,
            position: found.position,
            occurrenceKey: occurrenceKeyOf(found),
            actorId: found.authorMemberId,
            occurredAt: found.occurredAt,
            watchingMemberIds: loaded.watchingMemberIds,
            audience: Array.map(memberIds, (memberId) => {
              const snapshot = snapshotOf(loaded.snapshots, memberId);

              return {
                ...placementFor(memberId, placement),
                readThroughKey: snapshot.readThroughKey,
                repliedThroughKey: snapshot.repliedThroughKey,
                request: { identity: requestIdentityOf(found), mode: "conversational" as const },
              };
            }),
          }),
        ),
      ),
    ),
    (signals) => Option.toArray(Option.flatten(signals)),
  );
});

export const inlineReplySignals = ({
  payload: { messageId, recipientMemberId },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly messageId: string;
  readonly recipientMemberId: string;
}>) =>
  messageSignals({
    kind: "chat-inline-reply",
    messageId,
    memberIds: Array.filter(memberIds, (memberId) => memberId === recipientMemberId),
    occurrenceKeyOf: ({ position }) => position.key,
    requestIdentityOf: () => `reply:${messageId}`,
    placement: { reason: "repliedToYou", tier: "needsYou", verb: "reply", target: messageId },
  });

export const commentMentionSignals = ({
  payload: { commentId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly commentId: string }>) =>
  messageSignals({
    kind: "person-mentioned-in-comment",
    messageId: commentId,
    memberIds,
    occurrenceKeyOf: () => `mention:${commentId}`,
    requestIdentityOf: () => `mention:${commentId}`,
    placement: { reason: "mentioned", tier: "needsYou", verb: "reply", target: commentId },
  });
