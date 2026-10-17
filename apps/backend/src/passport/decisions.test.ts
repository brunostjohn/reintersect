import type { DecisionParticipantRole, Prisma } from "@reintersect/database/generatedClient";
import type { PassportSubject } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID, teamAccessibleBy } from "@reintersect/database";
import { createAllDbsLayer, seedDecision, validParagraphContent } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { decisionEvents, decisionsChapter } from "./decisions";

const at = (iso: string) => Date.parse(iso);

const seedPerson = Effect.fn("test.passport.seedPerson")(function* (name: string) {
  const db = yield* PrismaService;

  const userId = createId();
  const memberId = createId();

  yield* db.user.create({
    data: { id: userId, name, email: `${userId}@example.com`, emailVerified: true },
  });
  yield* db.member.create({
    data: { id: memberId, organizationId: REINTERSECT_ORG_ID, userId, role: "member" },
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

interface DecisionSeat {
  readonly memberId: string;
  readonly role: DecisionParticipantRole;
}

interface SeedParticipatedDecisionOptions {
  readonly postId: string;
  readonly createdAt: Date;
  readonly seats: ReadonlyArray<DecisionSeat>;
}

const seedParticipatedDecision = Effect.fn("test.passport.seedParticipatedDecision")(function* ({
  postId,
  createdAt,
  seats,
}: SeedParticipatedDecisionOptions) {
  const db = yield* PrismaService;

  const decisionId = yield* seedDecision({ postId, titleText: "Ship the beta", createdAt });

  yield* Effect.forEach(seats, ({ memberId, role }, rank) =>
    db.teamMessageBoardPostDecisionParticipant.create({
      data: { decisionId, memberId, role, rank },
    }),
  );
});

type SeedCommitmentOptions = Pick<
  Prisma.AgentMemoryUncheckedCreateInput,
  "scopeKind" | "scopeKey" | "memberId" | "teamId" | "aboutMemberId" | "keptAt" | "forgottenAt"
>;

const seedCommitment = Effect.fn("test.passport.seedCommitment")(function* (
  options: SeedCommitmentOptions,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "commitment",
      text: "Send the launch notes",
      contentHash: id,
      ...options,
    },
  });
});

const circleIdsFor = Effect.fn("test.passport.circleIdsFor")(function* (subject: PassportSubject) {
  const db = yield* PrismaService;

  const teams = yield* db.team.findMany({ where: teamAccessibleBy(subject), select: { id: true } });

  return Array.map(teams, ({ id }) => id);
});

const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

describe("passport decision events", () => {
  it.effect(
    "collects current decisions in current circles and owned ones",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson("Bea Bearer");
        const peer = yield* seedPerson("Pia Peer");
        const active = yield* seedCircle([
          { memberId: bearer.memberId },
          { memberId: peer.memberId },
        ]);
        const left = yield* seedCircle([
          { memberId: bearer.memberId, disabled: true },
          { memberId: peer.memberId },
        ]);
        const activePost = yield* seedPost(active, peer.memberId);
        const secondPost = yield* seedPost(active, bearer.memberId);
        const leftPost = yield* seedPost(left, peer.memberId);

        yield* seedParticipatedDecision({
          postId: activePost,
          createdAt: new Date("2026-09-01T10:00:00.000Z"),
          seats: [{ memberId: bearer.memberId, role: "action_owner" }],
        });
        yield* seedParticipatedDecision({
          postId: activePost,
          createdAt: new Date("2026-09-08T10:00:00.000Z"),
          seats: [
            { memberId: bearer.memberId, role: "action_owner" },
            { memberId: peer.memberId, role: "contributor" },
          ],
        });
        yield* seedParticipatedDecision({
          postId: secondPost,
          createdAt: new Date("2026-09-15T10:00:00.000Z"),
          seats: [
            { memberId: peer.memberId, role: "action_owner" },
            { memberId: bearer.memberId, role: "contributor" },
          ],
        });
        yield* seedParticipatedDecision({
          postId: leftPost,
          createdAt: new Date("2026-09-22T10:00:00.000Z"),
          seats: [{ memberId: bearer.memberId, role: "action_owner" }],
        });

        const circleIds = yield* circleIdsFor(bearer);
        const events = yield* decisionEvents({ subject: bearer, circleIds });

        expect(circleIds).toStrictEqual([active]);
        expect(Array.sort(events.shaped, Order.number)).toStrictEqual([
          at("2026-09-08T10:00:00.000Z"),
          at("2026-09-15T10:00:00.000Z"),
        ]);
        expect(events.owned).toStrictEqual([at("2026-09-08T10:00:00.000Z")]);
        expect(events.kept).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "collects kept promises about the bearer that the bearer can read",
    Effect.fn(
      function* () {
        const bearer = yield* seedPerson("Bea Bearer");
        const peer = yield* seedPerson("Pia Peer");
        const active = yield* seedCircle([
          { memberId: bearer.memberId },
          { memberId: peer.memberId },
        ]);
        const left = yield* seedCircle([
          { memberId: bearer.memberId, disabled: true },
          { memberId: peer.memberId },
        ]);
        const keptAt = (day: number) => new Date(Date.UTC(2026, 8, day, 12));

        yield* seedCommitment({
          scopeKind: "workspace",
          scopeKey: WORKSPACE_SCOPE_KEY,
          aboutMemberId: bearer.memberId,
          keptAt: keptAt(1),
        });
        yield* seedCommitment({
          scopeKind: "circle",
          scopeKey: `circle:${active}`,
          teamId: active,
          aboutMemberId: bearer.memberId,
          keptAt: keptAt(2),
        });
        yield* seedCommitment({
          scopeKind: "member",
          scopeKey: `member:${bearer.memberId}`,
          memberId: bearer.memberId,
          aboutMemberId: bearer.memberId,
          keptAt: keptAt(3),
        });
        yield* seedCommitment({
          scopeKind: "workspace",
          scopeKey: WORKSPACE_SCOPE_KEY,
          aboutMemberId: peer.memberId,
          keptAt: keptAt(4),
        });
        yield* seedCommitment({
          scopeKind: "member",
          scopeKey: `member:${peer.memberId}`,
          memberId: peer.memberId,
          aboutMemberId: bearer.memberId,
          keptAt: keptAt(5),
        });
        yield* seedCommitment({
          scopeKind: "circle",
          scopeKey: `circle:${left}`,
          teamId: left,
          aboutMemberId: bearer.memberId,
          keptAt: keptAt(6),
        });
        yield* seedCommitment({
          scopeKind: "workspace",
          scopeKey: WORKSPACE_SCOPE_KEY,
          aboutMemberId: bearer.memberId,
          keptAt: keptAt(7),
          forgottenAt: keptAt(8),
        });
        yield* seedCommitment({
          scopeKind: "workspace",
          scopeKey: WORKSPACE_SCOPE_KEY,
          aboutMemberId: bearer.memberId,
          keptAt: null,
        });

        const circleIds = yield* circleIdsFor(bearer);
        const events = yield* decisionEvents({ subject: bearer, circleIds });

        expect(Array.sort(events.kept, Order.number)).toStrictEqual([
          keptAt(1).getTime(),
          keptAt(2).getTime(),
          keptAt(3).getTime(),
        ]);
        expect(events.shaped).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("passport decisions chapter", () => {
  const range = { startAt: at("2026-09-16T12:00:00.000Z"), endAt: at("2026-10-07T09:00:00.000Z") };

  it("drops the chapter when nothing was shaped or kept", () => {
    expect(
      Option.isNone(decisionsChapter({ events: { shaped: [], owned: [], kept: [] }, ...range })),
    ).toBe(true);
  });

  it("keeps the chapter for kept promises alone", () => {
    const chapter = decisionsChapter({
      events: { shaped: [], owned: [], kept: [at("2026-09-30T08:00:00.000Z")] },
      ...range,
    });

    expect(Option.getOrNull(chapter)).toStrictEqual({
      shaped: 0,
      owned: 0,
      kept: 1,
      weekly: [
        { weekStart: at("2026-09-14T00:00:00.000Z"), shaped: 0, owned: 0, kept: 0 },
        { weekStart: at("2026-09-21T00:00:00.000Z"), shaped: 0, owned: 0, kept: 0 },
        { weekStart: at("2026-09-28T00:00:00.000Z"), shaped: 0, owned: 0, kept: 1 },
        { weekStart: at("2026-10-05T00:00:00.000Z"), shaped: 0, owned: 0, kept: 0 },
      ],
    });
  });

  it("buckets events into dense Monday weeks with early events in the first week", () => {
    const chapter = decisionsChapter({
      events: {
        shaped: [
          at("2026-08-01T09:00:00.000Z"),
          at("2026-09-22T09:00:00.000Z"),
          at("2026-09-27T23:59:00.000Z"),
          at("2026-10-06T09:00:00.000Z"),
        ],
        owned: [at("2026-09-22T09:00:00.000Z")],
        kept: [at("2026-09-29T09:00:00.000Z"), at("2026-10-07T08:00:00.000Z")],
      },
      ...range,
    });

    expect(Option.getOrNull(chapter)).toStrictEqual({
      shaped: 4,
      owned: 1,
      kept: 2,
      weekly: [
        { weekStart: at("2026-09-14T00:00:00.000Z"), shaped: 1, owned: 0, kept: 0 },
        { weekStart: at("2026-09-21T00:00:00.000Z"), shaped: 2, owned: 1, kept: 0 },
        { weekStart: at("2026-09-28T00:00:00.000Z"), shaped: 0, owned: 0, kept: 1 },
        { weekStart: at("2026-10-05T00:00:00.000Z"), shaped: 1, owned: 0, kept: 1 },
      ],
    });
  });
});
