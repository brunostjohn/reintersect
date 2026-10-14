import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { circleQueries, THIS_CIRCLE_MEMBERS_LIMIT } from "#queries/circles";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const VISITED_AT = Date.UTC(2400, 0, 1);

const TEAMMATES = THIS_CIRCLE_MEMBERS_LIMIT + 8;

const joinTeammate = Effect.fn("test.joinTeammate")(function* (index: number) {
  const db = yield* PrismaService;
  const userId = createId();

  yield* db.user.create({
    data: {
      id: userId,
      name: `Teammate ${index}`,
      email: `${userId}@test.com`,
      emailVerified: true,
      firstName: "Teammate",
      lastName: `${index}`,
    },
  });

  const member = yield* db.member.create({
    data: { id: createId(), userId, organizationId: REINTERSECT_ORG_ID, role: "member" },
  });

  yield* db.teamMember.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      memberId: member.id,
      role: "member",
      joinedAt: new Date(VISITED_AT - index * 60_000),
      lastVisitedAt: new Date(VISITED_AT - index * 60_000),
    },
  });

  return member.id;
});

const thisCircle = runZQL(
  circleQueries.thisCircle.fn({ args: { circleSlug: "all-hands" }, ctx: bruno }),
);

const connectAllHands = Effect.fn("test.connectAllHands")(function* () {
  const db = yield* PrismaService;
  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      displayName: "Rocicorp",
    },
  });
  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

describe("circles.thisCircle", () => {
  it.effect(
    "carries only the most recently active other members, with a capped slice",
    () =>
      Effect.gen(function* () {
        const joined = yield* Effect.forEach(
          Array.from({ length: TEAMMATES }, (_, index) => index),
          joinTeammate,
        );

        const circle = yield* thisCircle;
        const memberIds = (circle?.teamMembers ?? []).map(({ memberId }) => memberId);

        expect(memberIds).toStrictEqual(joined.slice(0, THIS_CIRCLE_MEMBERS_LIMIT));
        expect(memberIds).not.toContain(BRUNO_MEMBER_ID);
        expect(circle?.teamMembers[0]?.member?.user?.name).toBe("Teammate 0");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "moves a member into the slice once they visit",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* Effect.forEach(
          Array.from({ length: TEAMMATES }, (_, index) => index),
          joinTeammate,
        );

        const before = yield* thisCircle;

        expect(before?.teamMembers.map(({ memberId }) => memberId)).not.toContain(FABIA_MEMBER_ID);

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID } },
          data: { lastVisitedAt: new Date(VISITED_AT + 60_000) },
        });

        const after = yield* thisCircle;

        expect(after?.teamMembers[0]?.memberId).toBe(FABIA_MEMBER_ID);
        expect(after?.teamMembers).toHaveLength(THIS_CIRCLE_MEMBERS_LIMIT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "carries no connection peer for a circle that isn't connected",
    () =>
      Effect.gen(function* () {
        const circle = yield* thisCircle;

        expect(circle?.connectPeer ?? undefined).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "carries the connection's peers so the circle's chat surface can be chosen from it",
    () =>
      Effect.gen(function* () {
        yield* connectAllHands();

        const circle = yield* thisCircle;
        const peers = circle?.connectPeer?.connection?.peers ?? [];

        expect(circle?.connectPeer?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(peers.map(({ role, kind, status }) => ({ role, kind, status }))).toEqual(
          expect.arrayContaining([
            { role: "host", kind: "reintersect", status: "active" },
            { role: "peer", kind: "reintersect", status: "active" },
          ]),
        );
        expect(peers).toHaveLength(2);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
