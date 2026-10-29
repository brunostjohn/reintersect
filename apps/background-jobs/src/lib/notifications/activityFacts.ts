import type { ActivityDataFields } from "./activityFields";
import type { ActivityFactSource, ActivityFacts } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { Array, Clock, Config, Effect, Match, Option, pipe } from "effect";
import { actorOf, EMPTY_ACTIVITY_FACTS, fieldOf } from "./activityFields";
import { activeNotificationMuteWhere } from "./notificationMute";

const promiseDueNeedsYou = Config.boolean("PROMISE_DUE_NEEDS_YOU").pipe(
  Config.withDefault(true),
  Effect.orDie,
);

const messagePlace = Effect.fn("activity.facts.messagePlace")(function* (messageId: string) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId },
    select: { postId: true, teamId: true },
  });

  return Option.fromNullable(message);
});

const unfiledMessageFacts = Effect.fn("activity.facts.unfiledMessage")(function* (
  circleId: string,
) {
  const db = yield* PrismaService;

  const circle = yield* db.team.findUnique({ where: { id: circleId }, select: { kind: true } });

  return Option.map(
    Option.fromNullable(circle),
    ({ kind }): ActivityFacts => ({
      ...EMPTY_ACTIVITY_FACTS,
      circleId: Option.some(circleId),
      circleKind: Option.some(kind),
    }),
  );
});

interface ConversationFactsOptions {
  readonly fields: ActivityDataFields;
  readonly withParticipants: boolean;
}

const conversationFacts = Effect.fn("activity.facts.conversation")(function* ({
  fields,
  withParticipants,
}: ConversationFactsOptions) {
  const db = yield* PrismaService;

  const direct = fieldOf(fields.postId);
  const messageId = fieldOf(fields.messageId);
  const message = yield* Effect.transposeMapOption(
    Option.filter(messageId, () => Option.isNone(direct)),
    messagePlace,
  ).pipe(Effect.map(Option.flatten));
  const postId = Option.orElse(direct, () =>
    Option.flatMapNullable(message, (place) => place.postId),
  );
  if (Option.isNone(postId)) {
    const circleId = Option.flatMap(messageId, () =>
      Option.orElse(
        Option.flatMapNullable(message, (place) => place.teamId),
        () => fieldOf(fields.circleId),
      ),
    );

    return yield* Option.match(circleId, {
      onNone: () => Effect.succeedNone,
      onSome: unfiledMessageFacts,
    });
  }

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId.value },
    select: {
      teamId: true,
      team: { select: { kind: true } },
      card: { select: { id: true, titleText: true, titleSource: true } },
    },
  });
  if (post === null) return Option.none<ActivityFacts>();

  const participants = withParticipants
    ? yield* db.conversationMember.findMany({
        where: { postId: postId.value, participant: true },
        select: { memberId: true },
      })
    : [];
  const card = Option.fromNullable(post.card);

  return Option.some<ActivityFacts>({
    ...EMPTY_ACTIVITY_FACTS,
    postId,
    cardId: Option.map(card, ({ id }) => id),
    circleId: Option.some(post.teamId),
    circleKind: Option.some(post.team.kind),
    title: pipe(
      Option.map(card, ({ titleText }) => titleText),
      Option.orElse(() => fieldOf(fields.postTitle)),
    ),
    titleByMachine: Option.exists(card, ({ titleSource }) => titleSource === "machine"),
    participantIds: Array.map(participants, ({ memberId }) => memberId),
  });
});

const agentFacts = Effect.fn("activity.facts.agent")(function* (conversationId: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      ...conversationTurnStateSelect,
      memberId: true,
      title: true,
      conversationType: true,
    },
  });
  if (conversation === null) return Option.none<ActivityFacts>();

  const latest = yield* db.memberAgentConversationAssistantMessage.findFirst({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    select: { triggeredById: true },
  });

  return Option.some<ActivityFacts>({
    ...EMPTY_ACTIVITY_FACTS,
    title: Option.fromNullable(conversation.title),
    titleByMachine: true,
    agentKind: Option.some(conversation.conversationType),
    turnStarterId: pipe(
      Option.fromNullable(latest?.triggeredById),
      Option.orElse(() =>
        Option.fromNullable(conversationTurnState(conversation).generationRequestedById),
      ),
      Option.orElse(() => Option.some(conversation.memberId)),
    ),
  });
});

const nonBlank = (text: string | null | undefined) =>
  Option.filter(Option.fromNullable(text), (value) => value.trim().length > 0);

const callFacts = Effect.fn("activity.facts.call")(function* (callId: string) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      title: true,
      teamId: true,
      dmMemberAId: true,
      dmMemberBId: true,
      summary: true,
      post: { select: { card: { select: { titleText: true, titleSource: true } } } },
      participants: {
        where: { invitedAt: { not: null }, memberId: { not: null } },
        select: { memberId: true },
      },
    },
  });

  return Option.map(
    Option.fromNullable(call),
    ({ title, teamId, dmMemberAId, dmMemberBId, summary, post, participants }): ActivityFacts => {
      const shown = pipe(
        Option.map(nonBlank(title), (text) => ({ text, byMachine: false })),
        Option.orElse(() =>
          Option.flatMap(Option.fromNullable(post?.card), ({ titleText, titleSource }) =>
            Option.map(nonBlank(titleText), (text) => ({
              text,
              byMachine: titleSource === "machine",
            })),
          ),
        ),
        Option.orElse(() =>
          Option.map(nonBlank(summary?.headline), (text) => ({ text, byMachine: true })),
        ),
      );

      return {
        ...EMPTY_ACTIVITY_FACTS,
        circleId: Option.fromNullable(teamId),
        title: Option.map(shown, ({ text }) => text),
        titleByMachine: Option.exists(shown, ({ byMachine }) => byMachine),
        participantIds: Array.filterMap(
          [dmMemberAId, dmMemberBId, ...Array.map(participants, ({ memberId }) => memberId)],
          Option.fromNullable,
        ),
      };
    },
  );
});

const appStreamFacts = Effect.fn("activity.facts.appStream")(function* (appStreamId: string) {
  const db = yield* PrismaService;

  const stream = yield* db.appStream.findUnique({
    where: { id: appStreamId },
    select: { name: true, teamId: true },
  });

  return Option.map(
    Option.fromNullable(stream),
    ({ name, teamId }): ActivityFacts => ({
      ...EMPTY_ACTIVITY_FACTS,
      circleId: Option.some(teamId),
      title: Option.some(name),
    }),
  );
});

const directMessageFacts = Effect.fn("activity.facts.directMessage")(function* (senderId: string) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const muted = yield* db.memberChatConversation.findMany({
    where: { fromMemberId: senderId, ...activeNotificationMuteWhere(new Date(now)) },
    select: { toMemberId: true },
  });

  return Option.some<ActivityFacts>({
    ...EMPTY_ACTIVITY_FACTS,
    mutedMemberIds: Array.map(muted, ({ toMemberId }) => toMemberId),
  });
});

const promiseFacts = Effect.fn("activity.facts.promise")(function* (
  promiseId: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const needsYou = yield* promiseDueNeedsYou;
  const promise = yield* Effect.transposeMapOption(promiseId, (id) =>
    db.memberPromise
      .findUnique({ where: { id }, select: { text: true, teamId: true } })
      .pipe(Effect.map((row) => Option.fromNullable(row))),
  ).pipe(Effect.map(Option.flatten));

  return Option.some<ActivityFacts>({
    ...EMPTY_ACTIVITY_FACTS,
    circleId: Option.flatMap(promise, ({ teamId }) => Option.fromNullable(teamId)),
    title: Option.map(promise, ({ text }) => text),
    promiseDueNeedsYou: needsYou,
  });
});

const storyFacts = Effect.fn("activity.facts.story")(function* (storyId: string) {
  const db = yield* PrismaService;

  const story = yield* db.story.findUnique({
    where: { id: storyId },
    select: { title: true, titleSource: true },
  });

  return Option.map(
    Option.fromNullable(story),
    ({ title, titleSource }): ActivityFacts => ({
      ...EMPTY_ACTIVITY_FACTS,
      title: Option.liftPredicate(title, (named) => named.trim() !== ""),
      titleByMachine: titleSource === "machine",
    }),
  );
});

const subjectFacts = (source: ActivityFactSource, fields: ActivityDataFields) =>
  Match.value(source).pipe(
    Match.when("conversation", () => conversationFacts({ fields, withParticipants: false })),
    Match.when("conversationParticipants", () =>
      conversationFacts({ fields, withParticipants: true }),
    ),
    Match.when("agentChat", () =>
      Option.match(fieldOf(fields.conversationId), {
        onNone: () => Effect.succeedNone,
        onSome: agentFacts,
      }),
    ),
    Match.when("call", () =>
      Option.match(fieldOf(fields.callId), { onNone: () => Effect.succeedNone, onSome: callFacts }),
    ),
    Match.when("appStream", () =>
      Option.match(fieldOf(fields.appStreamId), {
        onNone: () => Effect.succeedNone,
        onSome: appStreamFacts,
      }),
    ),
    Match.when("directMessage", () =>
      Option.match(Option.fromNullable(actorOf(fields)), {
        onNone: () => Effect.succeedNone,
        onSome: directMessageFacts,
      }),
    ),
    Match.when("promise", () => promiseFacts(fieldOf(fields.promiseId))),
    Match.when("story", () =>
      Option.match(fieldOf(fields.storyId), {
        onNone: () => Effect.succeedNone,
        onSome: storyFacts,
      }),
    ),
    Match.when("none", () => Effect.succeedNone),
    Match.exhaustive,
  );

export const loadActivityFacts = Effect.fn("activity.facts.load")(
  (source: ActivityFactSource, fields: ActivityDataFields) =>
    subjectFacts(source, fields).pipe(Effect.map(Option.getOrElse(() => EMPTY_ACTIVITY_FACTS))),
);
