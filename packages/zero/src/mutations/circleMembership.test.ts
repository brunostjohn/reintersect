import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Exit, Option, Ref } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import {
  CIRCLE_PIN_LIMIT,
  type CircleJoinEntry,
  CircleJoinLog,
  circleMembershipClientMutators,
  postReactionClientMutators,
} from "#mutations/index";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const membership = (teamId: string, memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember
      .findFirst({ where: { teamId, memberId } })
      .pipe(Effect.andThen(Option.fromNullable)),
  );

const extraCircles = (count: number, external = false) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const teamIds = Array.makeBy(count, () => createId());

    yield* db.team.createMany({
      data: Array.map(teamIds, (id, index) => ({
        id,
        name: `Pinned ${index}`,
        slug: `pinned-${index}-${id}`,
        emoji: "📌",
        orgId: REINTERSECT_ORG_ID,
        visibility: "private" as const,
        external,
      })),
    });
    yield* db.teamHead.createMany({
      data: Array.map(teamIds, (id) => ({ id, createdAt: new Date() })),
    });
    yield* db.teamMember.createMany({
      data: Array.map(teamIds, (teamId) => ({
        teamId,
        memberId: BRUNO_MEMBER_ID,
        role: "owner" as const,
        disabled: false,
        notificationMode: "all" as const,
      })),
    });

    return teamIds;
  });

const CONNECTED_TEAM_ID = "seedcx-team-orbit";

const connectedCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      head: { create: { createdAt: new Date() } },
      id: CONNECTED_TEAM_ID,
      name: "Orbit",
      slug: "orbit-connected",
      emoji: "🛰️",
      orgId: REINTERSECT_ORG_ID,
      external: true,
      teamMembers: {
        create: { memberId: BRUNO_MEMBER_ID, role: "member", joinedAt: null },
      },
    },
  });

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: CONNECTED_TEAM_ID,
      displayName: "Orbit Labs",
    },
  });
});

const recordJoins = Effect.gen(function* () {
  const joins = yield* Ref.make<ReadonlyArray<CircleJoinEntry>>([]);
  const log = CircleJoinLog.of({ joined: (entry) => Ref.update(joins, Array.append(entry)) });

  return { joins, log };
});

describe("[zero.client] circleMembership.pin", () => {
  it.effect(
    "appends pins in order and treats a repeat pin as done",
    Effect.fn(
      function* () {
        yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: BRUNO_TEAM_ID, position: "a0" },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: ALL_HANDS_TEAM_ID, position: "a0" },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: BRUNO_TEAM_ID, position: "zz" },
          ctx: BRUNO,
        });

        const first = yield* membership(BRUNO_TEAM_ID, BRUNO_MEMBER_ID);
        const second = yield* membership(ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID);

        expect(first.pinPosition).toBe("a0");
        expect(second.pinPosition).not.toBeNull();
        expect((second.pinPosition ?? "") > (first.pinPosition ?? "")).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an eighth pin",
    Effect.fn(
      function* () {
        const teamIds = yield* extraCircles(CIRCLE_PIN_LIMIT + 1);
        const [last, ...rest] = Array.reverse(teamIds);

        yield* Effect.forEach(
          Array.reverse(rest),
          (teamId, index) =>
            runMutator(circleMembershipClientMutators.pin, {
              args: { teamId, position: `a${index}` },
              ctx: BRUNO,
            }),
          { discard: true },
        );

        const result = yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: last ?? "", position: "b0" },
          ctx: BRUNO,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Unpin a circle to pin another." })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each([false, true])(
    "allows seven pins with the opposite group full (external=%s), then refuses an eighth",
    Effect.fn(
      function* (external) {
        const db = yield* PrismaService;
        const otherGroup = yield* extraCircles(CIRCLE_PIN_LIMIT, !external);
        const teamIds = yield* extraCircles(CIRCLE_PIN_LIMIT + 1, external);

        yield* db.teamMember.updateMany({
          where: { teamId: { in: otherGroup }, memberId: BRUNO_MEMBER_ID },
          data: { pinPosition: "a9" },
        });
        yield* Effect.forEach(
          Array.take(teamIds, CIRCLE_PIN_LIMIT),
          (teamId, index) =>
            runMutator(circleMembershipClientMutators.pin, {
              args: { teamId, position: `a${index}` },
              ctx: BRUNO,
            }),
          { discard: true },
        );

        const first = yield* membership(Array.unsafeGet(teamIds, 0), BRUNO_MEMBER_ID);
        const result = yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: Array.unsafeGet(teamIds, CIRCLE_PIN_LIMIT), position: "b0" },
          ctx: BRUNO,
        }).pipe(Effect.exit);
        const pinned = yield* db.teamMember.count({
          where: { memberId: BRUNO_MEMBER_ID, pinPosition: { not: null } },
        });

        expect(first.pinPosition).toBe("a0");
        expect(pinned).toBe(2 * CIRCLE_PIN_LIMIT);
        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Unpin a circle to pin another." })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle you aren't in",
    Effect.fn(
      function* () {
        const result = yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: AUSTIN_TEAM_ID, position: "a0" },
          ctx: BRUNO,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You aren't in that circle." })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleMembership.unpin and movePin", () => {
  it.effect.each([false, true])(
    "ignores reorder neighbours from the opposite group (external=%s)",
    Effect.fn(
      function* (external) {
        const teamId = Array.unsafeGet(yield* extraCircles(1, external), 0);
        const otherTeamId = Array.unsafeGet(yield* extraCircles(1, !external), 0);

        yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId, position: "a1" },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: otherTeamId, position: "a2" },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.movePin, {
          args: {
            teamId,
            position: "a0",
            beforeTeamId: otherTeamId,
            afterTeamId: null,
            method: "drag",
          },
          ctx: BRUNO,
        });

        expect((yield* membership(teamId, BRUNO_MEMBER_ID)).pinPosition).toBe("a0");

        yield* runMutator(circleMembershipClientMutators.movePin, {
          args: {
            teamId,
            position: "a3",
            beforeTeamId: null,
            afterTeamId: otherTeamId,
            method: "menu",
          },
          ctx: BRUNO,
        });

        expect((yield* membership(teamId, BRUNO_MEMBER_ID)).pinPosition).toBe("a3");
        expect((yield* membership(otherTeamId, BRUNO_MEMBER_ID)).pinPosition).toBe("a2");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves a pin between its neighbours and clears it on unpin",
    Effect.fn(
      function* () {
        const [first, second, third] = yield* extraCircles(3);

        yield* Effect.forEach(
          [first, second, third],
          (teamId, index) =>
            runMutator(circleMembershipClientMutators.pin, {
              args: { teamId: teamId ?? "", position: `a${index}` },
              ctx: BRUNO,
            }),
          { discard: true },
        );

        yield* runMutator(circleMembershipClientMutators.movePin, {
          args: {
            teamId: third ?? "",
            position: "a0V",
            beforeTeamId: first ?? null,
            afterTeamId: second ?? null,
            method: "drag",
          },
          ctx: BRUNO,
        });

        const moved = yield* membership(third ?? "", BRUNO_MEMBER_ID);

        expect(moved.pinPosition).toBe("a0V");

        yield* runMutator(circleMembershipClientMutators.unpin, {
          args: { teamId: third ?? "" },
          ctx: BRUNO,
        });

        expect((yield* membership(third ?? "", BRUNO_MEMBER_ID)).pinPosition).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleMembership joining", () => {
  it.effect(
    "an explicit join sets joinedAt once and logs the source",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { joins, log } = yield* recordJoins;

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
          data: { joinedAt: null },
        });

        yield* runMutator(circleMembershipClientMutators.join, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: FABIA,
        }).pipe(Effect.provideService(CircleJoinLog, log));
        yield* runMutator(circleMembershipClientMutators.join, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: FABIA,
        }).pipe(Effect.provideService(CircleJoinLog, log));

        expect((yield* membership(ALL_HANDS_TEAM_ID, FABIA_MEMBER_ID)).joinedAt).not.toBeNull();
        expect(yield* Ref.get(joins)).toStrictEqual([
          {
            teamId: ALL_HANDS_TEAM_ID,
            teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
            source: "explicit",
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "a first reaction joins a peeking member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { joins, log } = yield* recordJoins;

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
          data: { joinedAt: null },
        });

        yield* runMutator(postReactionClientMutators.create, {
          args: {
            emoji: "🪐",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: FABIA,
        }).pipe(Effect.provideService(CircleJoinLog, log));

        expect((yield* membership(ALL_HANDS_TEAM_ID, FABIA_MEMBER_ID)).joinedAt).not.toBeNull();
        expect(Array.map(yield* Ref.get(joins), ({ source }) => source)).toStrictEqual([
          "reaction",
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "a reaction from a joined member logs nothing",
    Effect.fn(
      function* () {
        const { joins, log } = yield* recordJoins;

        yield* runMutator(postReactionClientMutators.create, {
          args: {
            emoji: "🎉",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: FABIA,
        }).pipe(Effect.provideService(CircleJoinLog, log));

        expect(yield* Ref.get(joins)).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleMembership.markVisited", () => {
  it.effect(
    "records a visit and skips another inside the throttle",
    Effect.fn(
      function* () {
        yield* runMutator(circleMembershipClientMutators.markVisited, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: BRUNO,
        });

        const first = (yield* membership(BRUNO_TEAM_ID, BRUNO_MEMBER_ID)).lastVisitedAt;

        yield* runMutator(circleMembershipClientMutators.markVisited, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: BRUNO,
        });

        const second = (yield* membership(BRUNO_TEAM_ID, BRUNO_MEMBER_ID)).lastVisitedAt;

        expect(first).not.toBeNull();
        expect(second?.getTime()).toBe(first?.getTime());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleMembership in a connected circle", () => {
  it.effect(
    "accepts a connected circle id that isn't a cuid2",
    Effect.fn(
      function* () {
        yield* connectedCircle;

        yield* runMutator(circleMembershipClientMutators.markVisited, {
          args: { teamId: CONNECTED_TEAM_ID },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.join, {
          args: { teamId: CONNECTED_TEAM_ID },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.pin, {
          args: { teamId: CONNECTED_TEAM_ID, position: "a0" },
          ctx: BRUNO,
        });
        yield* runMutator(circleMembershipClientMutators.movePin, {
          args: {
            teamId: CONNECTED_TEAM_ID,
            position: "a1",
            beforeTeamId: null,
            afterTeamId: null,
            method: "menu",
          },
          ctx: BRUNO,
        });

        const visited = yield* membership(CONNECTED_TEAM_ID, BRUNO_MEMBER_ID);

        expect(visited.lastVisitedAt).not.toBeNull();
        expect(visited.joinedAt).not.toBeNull();
        expect(visited.pinPosition).toBe("a1");

        yield* runMutator(circleMembershipClientMutators.unpin, {
          args: { teamId: CONNECTED_TEAM_ID },
          ctx: BRUNO,
        });

        expect((yield* membership(CONNECTED_TEAM_ID, BRUNO_MEMBER_ID)).pinPosition).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
