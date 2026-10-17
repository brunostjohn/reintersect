import type { DecisionParticipantRole } from "@reintersect/database/generatedClient";
import type { PassportPersonDraft, PassportSubject } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID, teamAccessibleBy } from "@reintersect/database";
import { createAllDbsLayer, seedDecision, validParagraphContent } from "@reintersect/zero/test";
import { Array, Effect, Number, Option } from "effect";
import { peopleChapter } from "./people";

const TRANSFORMED_AT = new Date("2026-09-01T00:00:00.000Z");

interface SeedPersonOptions {
  readonly name: string;
  readonly image?: string;
  readonly deactivated?: boolean;
}

const seedPerson = Effect.fn("test.passport.seedPerson")(function* ({
  name,
  image,
  deactivated = false,
}: SeedPersonOptions) {
  const db = yield* PrismaService;

  const userId = createId();
  const memberId = createId();

  yield* db.user.create({
    data: {
      id: userId,
      name,
      email: `${userId}@example.com`,
      emailVerified: true,
      image,
      imageTransformedAt: image === undefined ? null : TRANSFORMED_AT,
    },
  });
  yield* db.member.create({
    data: { id: memberId, organizationId: REINTERSECT_ORG_ID, userId, role: "member", deactivated },
  });
  yield* db.actor.create({ data: { id: memberId, kind: "member", memberId } });

  return { memberId, orgId: REINTERSECT_ORG_ID, userId } satisfies PassportSubject;
});

interface CircleSeat {
  readonly memberId: string;
  readonly disabled?: boolean;
}

const seedCircle = Effect.fn("test.passport.seedCircle")(function* (
  seats: ReadonlyArray<CircleSeat>,
) {
  const db = yield* PrismaService;

  const teamId = createId();

  yield* db.team.create({
    data: {
      id: teamId,
      name: "Launch",
      emoji: "L",
      slug: teamId,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: {
        create: Array.map(seats, ({ memberId, disabled = false }) => ({
          memberId,
          disabled,
          role: "member" as const,
        })),
      },
    },
  });

  return teamId;
});

const seedPost = Effect.fn("test.passport.seedPost")(function* (teamId: string, authorId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: { teamId, authorId, title: validParagraphContent, content: validParagraphContent },
  });

  return post.id;
});

interface SeedReplyOptions {
  readonly postId: string;
  readonly authorId: string;
  readonly internal?: boolean;
}

const seedReply = Effect.fn("test.passport.seedReply")(function* ({
  postId,
  authorId,
  internal = false,
}: SeedReplyOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: { postId, authorId, internal, content: validParagraphContent },
  });
});

interface CallSeat {
  readonly memberId: string;
  readonly joined: boolean;
}

interface SeedCallOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly seats: Array.NonEmptyReadonlyArray<CallSeat>;
}

const seedCall = Effect.fn("test.passport.seedCall")(function* ({
  teamId,
  postId,
  seats,
}: SeedCallOptions) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: Array.headNonEmpty(seats).memberId,
      status: "ended",
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
    },
  });
  yield* Effect.forEach(seats, ({ memberId, joined }) =>
    db.callParticipant.create({
      data: {
        callId,
        kind: "member",
        identity: `member:${memberId}`,
        memberId,
        firstJoinedAt: joined ? TRANSFORMED_AT : null,
      },
    }),
  );
});

interface DecisionSeat {
  readonly memberId: string;
  readonly role: DecisionParticipantRole;
}

const seedParticipatedDecision = Effect.fn("test.passport.seedParticipatedDecision")(function* (
  postId: string,
  seats: ReadonlyArray<DecisionSeat>,
) {
  const db = yield* PrismaService;

  const decisionId = yield* seedDecision({ postId, titleText: "Ship the beta" });

  yield* Effect.forEach(seats, ({ memberId, role }, rank) =>
    db.teamMessageBoardPostDecisionParticipant.create({
      data: { decisionId, memberId, role, rank },
    }),
  );
});

interface SeedDirectMessagesOptions {
  readonly from: string;
  readonly to: string;
  readonly messageCount: number;
}

const seedDirectMessages = Effect.fn("test.passport.seedDirectMessages")(function* ({
  from,
  to,
  messageCount,
}: SeedDirectMessagesOptions) {
  const db = yield* PrismaService;

  yield* db.memberChatConversation.create({
    data: { fromMemberId: from, toMemberId: to, messageCount },
  });
});

const chapterFor = Effect.fn("test.passport.chapterFor")(function* (subject: PassportSubject) {
  const db = yield* PrismaService;

  const teams = yield* db.team.findMany({ where: teamAccessibleBy(subject), select: { id: true } });

  return yield* peopleChapter({ subject, circleIds: Array.map(teams, ({ id }) => id) });
});

type ExpectedPerson = Pick<PassportPersonDraft, "memberId" | "name" | "score"> &
  Partial<PassportPersonDraft>;

const person = (fields: ExpectedPerson) =>
  ({
    avatar: null,
    sharedConversations: 0,
    sharedDecisions: 0,
    sharedCalls: 0,
    directMessages: 0,
    ...fields,
  }) satisfies PassportPersonDraft;

describe("passport people chapter", () => {
  it.effect(
    "counts conversations shared through posts and visible replies in current circles",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson({ name: "Bea Bearer" });
        const ada = yield* seedPerson({ name: "Ada Lovelace", image: "avatars/ada.png" });
        const ben = yield* seedPerson({ name: "Ben Okafor" });
        const cy = yield* seedPerson({ name: "Cy Gone", deactivated: true });
        const dee = yield* seedPerson({ name: "Dee Elsewhere" });
        const active = yield* seedCircle(
          Array.map([bearer, ada, ben, cy], ({ memberId }) => ({ memberId })),
        );
        const left = yield* seedCircle([
          { memberId: bearer.memberId, disabled: true },
          { memberId: dee.memberId },
        ]);
        const bearerPost = yield* seedPost(active, bearer.memberId);
        const benPost = yield* seedPost(active, ben.memberId);
        const adaPost = yield* seedPost(active, ada.memberId);
        const cyPost = yield* seedPost(active, cy.memberId);
        const leftPost = yield* seedPost(left, bearer.memberId);

        yield* seedReply({ postId: bearerPost, authorId: ada.memberId });
        yield* seedReply({ postId: bearerPost, authorId: ben.memberId, internal: true });
        yield* seedReply({ postId: benPost, authorId: bearer.memberId });
        yield* seedReply({ postId: benPost, authorId: ada.memberId });
        yield* seedReply({ postId: adaPost, authorId: bearer.memberId, internal: true });
        yield* seedReply({ postId: cyPost, authorId: bearer.memberId });
        yield* seedReply({ postId: leftPost, authorId: dee.memberId });

        const people = yield* chapterFor(bearer);

        expect(Option.getOrNull(people)).toStrictEqual([
          person({
            memberId: ada.memberId,
            name: "Ada Lovelace",
            avatar: { image: "avatars/ada.png", imageTransformedAt: TRANSFORMED_AT.getTime() },
            score: Number.round(Math.log(3), 4),
            sharedConversations: 2,
          }),
          person({
            memberId: ben.memberId,
            name: "Ben Okafor",
            score: Number.round(Math.LN2, 4),
            sharedConversations: 1,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "counts calls both people joined and decisions that are still current",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson({ name: "Bea Bearer" });
        const ada = yield* seedPerson({ name: "Ada Lovelace" });
        const ben = yield* seedPerson({ name: "Ben Okafor" });
        const cy = yield* seedPerson({ name: "Cy Author" });
        const dee = yield* seedPerson({ name: "Dee Elsewhere" });
        const active = yield* seedCircle(
          Array.map([bearer, ada, ben, cy], ({ memberId }) => ({ memberId })),
        );
        const left = yield* seedCircle([
          { memberId: bearer.memberId, disabled: true },
          { memberId: dee.memberId },
        ]);
        const activePost = yield* seedPost(active, cy.memberId);
        const leftPost = yield* seedPost(left, dee.memberId);

        yield* seedCall({
          teamId: active,
          postId: activePost,
          seats: [
            { memberId: bearer.memberId, joined: true },
            { memberId: ada.memberId, joined: true },
            { memberId: ben.memberId, joined: false },
          ],
        });
        yield* seedCall({
          teamId: active,
          postId: activePost,
          seats: [
            { memberId: bearer.memberId, joined: false },
            { memberId: ben.memberId, joined: true },
          ],
        });
        yield* seedCall({
          teamId: left,
          postId: leftPost,
          seats: [
            { memberId: bearer.memberId, joined: true },
            { memberId: dee.memberId, joined: true },
          ],
        });
        yield* seedParticipatedDecision(activePost, [
          { memberId: bearer.memberId, role: "action_owner" },
          { memberId: ben.memberId, role: "contributor" },
        ]);
        yield* seedParticipatedDecision(activePost, [
          { memberId: ada.memberId, role: "action_owner" },
          { memberId: bearer.memberId, role: "contributor" },
        ]);
        yield* seedParticipatedDecision(leftPost, [
          { memberId: bearer.memberId, role: "action_owner" },
          { memberId: dee.memberId, role: "contributor" },
        ]);

        const people = yield* chapterFor(bearer);

        expect(Option.getOrNull(people)).toStrictEqual([
          person({
            memberId: ada.memberId,
            name: "Ada Lovelace",
            score: Number.round(3 * Math.LN2, 4),
            sharedDecisions: 1,
            sharedCalls: 1,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "counts direct messages the bearer sent to active members",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson({ name: "Bea Bearer" });
        const ada = yield* seedPerson({ name: "Ada Lovelace" });
        const ben = yield* seedPerson({ name: "Ben Okafor" });
        const cy = yield* seedPerson({ name: "Cy Gone", deactivated: true });
        const dee = yield* seedPerson({ name: "Dee Quiet" });

        yield* seedDirectMessages({ from: bearer.memberId, to: ada.memberId, messageCount: 5 });
        yield* seedDirectMessages({ from: ben.memberId, to: bearer.memberId, messageCount: 3 });
        yield* seedDirectMessages({ from: bearer.memberId, to: cy.memberId, messageCount: 4 });
        yield* seedDirectMessages({ from: bearer.memberId, to: dee.memberId, messageCount: 0 });

        const people = yield* chapterFor(bearer);

        expect(Option.getOrNull(people)).toStrictEqual([
          person({
            memberId: ada.memberId,
            name: "Ada Lovelace",
            score: Number.round(Math.log(6), 4),
            directMessages: 5,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ranks by score, then name, and keeps the top eight",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson({ name: "Bea Bearer" });
        yield* Effect.forEach(
          [
            ["Hal", 10],
            ["Gus", 9],
            ["Fay", 8],
            ["Eve", 7],
            ["Dot", 6],
            ["Cal", 5],
            ["Bo", 4],
            ["Abe", 4],
            ["Zoe", 2],
            ["Yan", 1],
          ] as const,
          ([name, messageCount]) =>
            Effect.gen(function* () {
              const peer = yield* seedPerson({ name });

              yield* seedDirectMessages({ from: bearer.memberId, to: peer.memberId, messageCount });
            }),
          { discard: true },
        );

        const people = yield* chapterFor(bearer);

        expect(
          Option.map(people, (ranked) => Array.map(ranked, ({ name }) => name)).pipe(
            Option.getOrNull,
          ),
        ).toStrictEqual(["Hal", "Gus", "Fay", "Eve", "Dot", "Cal", "Abe", "Bo"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "drops the chapter when the bearer shares nothing with anyone",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson({ name: "Bea Bearer" });
        const peer = yield* seedPerson({ name: "Pia Peer" });
        const circle = yield* seedCircle([
          { memberId: bearer.memberId },
          { memberId: peer.memberId },
        ]);
        const post = yield* seedPost(circle, bearer.memberId);

        yield* seedReply({ postId: post, authorId: bearer.memberId });
        yield* seedDirectMessages({ from: peer.memberId, to: bearer.memberId, messageCount: 2 });

        const people = yield* chapterFor(bearer);

        expect(Option.isNone(people)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
