import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { RemoveCircleMemberNotifications } from "#jobs/removeCircleMemberNotifications";
import { RemovePostDecisionNotifications } from "#jobs/removePostDecisionNotifications";
import { RemoveWorkspaceMemberNotifications } from "#jobs/removeWorkspaceMemberNotifications";
import { jobs } from "#jobsList";

const { markActivityUnavailable, unavailable } = vi.hoisted(() => ({
  markActivityUnavailable: vi.fn(),
  unavailable: [] as Array<unknown>,
}));

vi.mock("#activity/settleRows", () => ({ markActivityUnavailable }));

interface MakePrismaLayerOptions {
  circleAccessRestored?: boolean;
  workspaceAccessRestored?: boolean;
}

const makePrismaLayer = ({
  circleAccessRestored = false,
  workspaceAccessRestored = false,
}: MakePrismaLayerOptions = {}) => {
  unavailable.length = 0;
  markActivityUnavailable.mockImplementation((options: unknown) =>
    Effect.sync(() => unavailable.push(options)),
  );
  const findMany = vi.fn(() => Effect.succeed([]));
  const findTeamMember = vi.fn(() =>
    Effect.succeed(circleAccessRestored ? { id: "team-member-id" } : null),
  );
  const findMember = vi.fn(() =>
    Effect.succeed(workspaceAccessRestored ? null : { id: "member-id" }),
  );
  const layer = Layer.succeed(PrismaService, {
    member: { findUnique: findMember },
    notification: { findMany },
    teamMember: { findUnique: findTeamMember },
  } as never);

  return { findMany, findMember, findTeamMember, layer };
};

const notificationSelection = {
  id: true,
  memberId: true,
  member: {
    select: { userId: true },
  },
};

describe("notification cleanup jobs", () => {
  const revokedAt = new Date("2026-08-12T00:00:00.000Z").getTime();
  const decisionId = "decision-id";

  it("registers and decodes the cleanup jobs", () => {
    expect(jobs).toEqual(
      expect.arrayContaining([
        RemoveCircleMemberNotifications,
        RemovePostDecisionNotifications,
        RemoveWorkspaceMemberNotifications,
      ]),
    );
    expect(
      Schema.decodeUnknownSync(RemoveCircleMemberNotifications.payload)({
        revocations: [{ teamId: "team-id", memberId: "member-id" }],
        revokedAt,
      }),
    ).toEqual({ revocations: [{ teamId: "team-id", memberId: "member-id" }], revokedAt });
    expect(
      Schema.decodeUnknownSync(RemoveWorkspaceMemberNotifications.payload)({
        memberId: "member-id",
        revokedAt,
      }),
    ).toEqual({ memberId: "member-id", revokedAt });
    expect(
      Schema.decodeUnknownSync(RemovePostDecisionNotifications.payload)({
        decisionId,
      }),
    ).toEqual({ decisionId });
  });

  it.effect("removes notifications for only the removed decision", () => {
    const { findMany, layer } = makePrismaLayer();

    return Effect.gen(function* () {
      yield* RemovePostDecisionNotifications.run({ decisionId }, Option.none());

      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        where: {
          memberId: undefined,
          deleteKeys: { hasSome: [NotificationKeys.decision(decisionId)] },
        },
        select: notificationSelection,
      });
    }).pipe(Effect.provide(Layer.merge(layer, RedisTestLayer)));
  });

  it.effect("translates circle access revocation into member and team scope", () => {
    const { findMany, layer } = makePrismaLayer();

    return Effect.gen(function* () {
      yield* RemoveCircleMemberNotifications.run(
        { revocations: [{ teamId: "team-id", memberId: "member-id" }], revokedAt },
        Option.none(),
      );

      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        where: {
          memberId: "member-id",
          createdAt: { lte: new Date(revokedAt) },
          deleteKeys: { hasSome: [NotificationKeys.team("team-id")] },
        },
        select: notificationSelection,
      });
      expect(unavailable).toEqual([{ memberId: "member-id", circleId: "team-id", at: revokedAt }]);
    }).pipe(Effect.provide(Layer.merge(layer, RedisTestLayer)));
  });

  it.effect("removes every notification for a removed workspace member", () => {
    const { findMany, layer } = makePrismaLayer();

    return Effect.gen(function* () {
      yield* RemoveWorkspaceMemberNotifications.run(
        { memberId: "member-id", revokedAt },
        Option.none(),
      );

      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        where: { memberId: "member-id", createdAt: { lte: new Date(revokedAt) } },
        select: notificationSelection,
      });
    }).pipe(Effect.provide(Layer.merge(layer, RedisTestLayer)));
  });

  it.effect("preserves circle notifications when access was restored", () => {
    const { findMany, findTeamMember, layer } = makePrismaLayer({ circleAccessRestored: true });

    return Effect.gen(function* () {
      yield* RemoveCircleMemberNotifications.run(
        { revocations: [{ teamId: "team-id", memberId: "member-id" }], revokedAt },
        Option.none(),
      );

      expect(findTeamMember).toHaveBeenCalledExactlyOnceWith({
        where: {
          teamId_memberId: { teamId: "team-id", memberId: "member-id" },
          disabled: false,
          member: { deactivated: false },
        },
        select: { id: true },
      });
      expect(findMany).not.toHaveBeenCalled();
      expect(unavailable).toEqual([]);
    }).pipe(Effect.provide(Layer.merge(layer, RedisTestLayer)));
  });

  it.effect("preserves workspace notifications when membership was restored", () => {
    const { findMany, findMember, layer } = makePrismaLayer({ workspaceAccessRestored: true });

    return Effect.gen(function* () {
      yield* RemoveWorkspaceMemberNotifications.run(
        { memberId: "member-id", revokedAt },
        Option.none(),
      );

      expect(findMember).toHaveBeenCalledExactlyOnceWith({
        where: { id: "member-id", deactivated: true },
        select: { id: true },
      });
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(Layer.merge(layer, RedisTestLayer)));
  });
});
