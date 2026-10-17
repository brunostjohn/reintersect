import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { presenceOverrideWhere } from "@reintersect/database/turnState";
import { CALL_RINGING_NOTIFICATION_TYPE } from "@reintersect/effect/schema";
import { Effect, Layer, TestClock } from "effect";
import { vi } from "vitest";
import { withoutDndSilencedPushes } from "./dndMembers";

const NOW = 1_800_000_000_000;

interface DndRowOptions {
  readonly id: string;
  readonly until?: Date | null;
  readonly dndCallsRing: boolean;
}

const NO_LEGACY_PRESENCE = {
  legacyPresenceOverride: null,
  legacyPresenceOverrideUntil: null,
  legacyCustomStatusEmoji: null,
  legacyCustomStatusText: null,
  legacyCustomStatusUntil: null,
  legacyInCallSince: null,
};

const dndRow = ({ id, until = null, dndCallsRing }: DndRowOptions) => ({
  id,
  dndCallsRing,
  ...NO_LEGACY_PRESENCE,
  presence: {
    presenceOverride: "dnd" as const,
    presenceOverrideUntil: until,
    customStatusEmoji: null,
    customStatusText: null,
    customStatusUntil: null,
    inCallSince: null,
  },
});

const legacyDndRow = ({ id, until = null, dndCallsRing }: DndRowOptions) => ({
  id,
  dndCallsRing,
  ...NO_LEGACY_PRESENCE,
  legacyPresenceOverride: "dnd" as const,
  legacyPresenceOverrideUntil: until,
  presence: null,
});

type DndRow = ReturnType<typeof dndRow> | ReturnType<typeof legacyDndRow>;

const delivery = (memberId: string, notificationType = "new-direct-message") =>
  ({
    id: `${memberId}-${notificationType}`,
    memberId,
    organizationId: "organization-id",
    notificationType,
  }) as NotificationDeliveryEncoded;

const prismaWith = (rows: ReadonlyArray<DndRow>) => {
  const findMany = vi.fn(() => Effect.succeed(rows));

  return {
    findMany,
    layer: Layer.succeed(PrismaService, { member: { findMany } } as never),
  };
};

describe("withoutDndSilencedPushes", () => {
  it.effect("drops pushes for members in do not disturb and keeps everyone else's", () => {
    const prisma = prismaWith([dndRow({ id: "dnd", dndCallsRing: true })]);

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const kept = yield* withoutDndSilencedPushes([delivery("dnd"), delivery("free")]);

      expect(kept.map(({ memberId }) => memberId)).toEqual(["free"]);
      expect(prisma.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ["dnd", "free"] }, ...presenceOverrideWhere("dnd") },
        }),
      );
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("lets call rings through unless the member silenced them too", () => {
    const prisma = prismaWith([
      dndRow({ id: "rings", dndCallsRing: true }),
      dndRow({ id: "silent", dndCallsRing: false }),
    ]);

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const kept = yield* withoutDndSilencedPushes([
        delivery("rings", CALL_RINGING_NOTIFICATION_TYPE),
        delivery("rings"),
        delivery("silent", CALL_RINGING_NOTIFICATION_TYPE),
      ]);

      expect(kept.map(({ id }) => id)).toEqual([`rings-${CALL_RINGING_NOTIFICATION_TYPE}`]);
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("sends again once do not disturb has run out", () => {
    const prisma = prismaWith([
      dndRow({ id: "lapsed", until: new Date(NOW), dndCallsRing: false }),
    ]);

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const kept = yield* withoutDndSilencedPushes([delivery("lapsed")]);

      expect(kept).toHaveLength(1);
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("reads do not disturb from the legacy columns before a presence row exists", () => {
    const prisma = prismaWith([legacyDndRow({ id: "legacy", dndCallsRing: false })]);

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const kept = yield* withoutDndSilencedPushes([delivery("legacy"), delivery("free")]);

      expect(kept.map(({ memberId }) => memberId)).toEqual(["free"]);
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("skips the lookup when there is nothing to push", () => {
    const prisma = prismaWith([]);

    return Effect.gen(function* () {
      expect(yield* withoutDndSilencedPushes([])).toEqual([]);
      expect(prisma.findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("sends every push when the do not disturb check cannot reach the database", () => {
    const findMany = vi.fn(() =>
      Effect.fail(
        new PrismaConnectionError({
          cause: new Error("down") as never,
          operation: "findMany",
          model: "member",
        }),
      ),
    );

    return Effect.gen(function* () {
      const kept = yield* withoutDndSilencedPushes([delivery("member")]);

      expect(kept).toHaveLength(1);
    }).pipe(Effect.provide(Layer.succeed(PrismaService, { member: { findMany } } as never)));
  });
});
