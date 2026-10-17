import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runZQL } from "#__test__/index";
import { memberPresence } from "#helpers/circleState";
import { personQueries } from "#queries/people";

const UNTIL = 1_800_000_000_000;

const queryStatuses = (ctx: typeof BRUNO_CTX) =>
  runZQL(personQueries.memberStatuses.fn({ args: undefined, ctx }));

describe("people.memberStatuses", () => {
  it.effect("returns the workspace's active members, the caller included, with their status", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const status = {
        presenceOverride: "dnd" as const,
        presenceOverrideUntil: new Date(UNTIL),
        customStatusEmoji: "🌴",
        customStatusText: "On holiday",
        inCallSince: new Date(UNTIL),
      };

      yield* db.memberPresence.upsert({
        where: { id: FABIA_MEMBER_ID },
        create: { id: FABIA_MEMBER_ID, ...status },
        update: status,
      });
      yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

      const rows = yield* queryStatuses(BRUNO_CTX);
      const active = yield* db.member.findMany({
        where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
        select: { id: true },
      });

      expect(rows.map(({ id }) => id).sort()).toEqual(active.map(({ id }) => id).sort());
      expect(rows.map(({ id }) => id)).toContain(BRUNO_MEMBER_ID);
      expect(rows.map(({ id }) => id)).not.toContain(AUSTIN_MEMBER_ID);
      const fabia = rows.find(({ id }) => id === FABIA_MEMBER_ID);

      expect(fabia?.dndCallsRing).toBe(true);
      expect(fabia && memberPresence(fabia)).toMatchObject({
        presenceOverride: "dnd",
        presenceOverrideUntil: UNTIL,
        customStatusEmoji: "🌴",
        customStatusText: "On holiday",
        inCallSince: UNTIL,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("falls back to the legacy status columns for a member without a presence row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.memberPresence.deleteMany({ where: { id: FABIA_MEMBER_ID } });
      yield* db.member.update({
        where: { id: FABIA_MEMBER_ID },
        data: { legacyPresenceOverride: "idle", legacyCustomStatusText: "Back soon" },
      });

      const rows = yield* queryStatuses(BRUNO_CTX);
      const fabia = rows.find(({ id }) => id === FABIA_MEMBER_ID);

      expect(fabia?.presence ?? null).toBeNull();
      expect(fabia && memberPresence(fabia)).toMatchObject({
        presenceOverride: "idle",
        customStatusText: "Back soon",
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing when the caller is not a member of the requested workspace", () =>
    Effect.gen(function* () {
      const rows = yield* queryStatuses({
        memberId: BRUNO_MEMBER_ID,
        orgId: SANDBOX_ORG_ID,
        userId: BRUNO_USER_ID,
      });

      expect(rows).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
