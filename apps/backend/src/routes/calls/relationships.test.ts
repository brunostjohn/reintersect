import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { callRelationshipsFor, circleRelationshipsFor } from "./relationships";

const ALEX_EMAIL = "alex@northwind.example";
const EARLIER_AT = new Date("2026-09-02T15:00:00.000Z");

const state = vi.hoisted(() => ({ extrasEnabled: true }));

vi.mock("#memoryExtrasFlag", async () => {
  const effect = await import("effect");

  return { memoryExtrasEnabled: () => effect.Effect.succeed(state.extrasEnabled) };
});

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

const seedNorthwind = Effect.gen(function* () {
  const db = yield* PrismaService;

  const earlierCallId = createId();

  yield* seedCall({ callId: earlierCallId, status: "ended", startedAt: EARLIER_AT });
  yield* db.callParticipant.createMany({
    data: [
      {
        callId: earlierCallId,
        kind: "member",
        identity: `member:${FABIA_MEMBER_ID}`,
        memberId: FABIA_MEMBER_ID,
        firstJoinedAt: EARLIER_AT,
      },
      {
        callId: earlierCallId,
        kind: "guest",
        identity: `guest:${createId()}`,
        guestName: "Alex Kim",
        guestEmail: ALEX_EMAIL,
        firstJoinedAt: EARLIER_AT,
      },
    ],
  });
  yield* db.callCounterpart.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      domain: "northwind.example",
      name: "Northwind",
      normalizedName: "northwind",
      firstCallAt: EARLIER_AT,
      lastCallAt: EARLIER_AT,
      callCount: 1,
      contacts: {
        create: {
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          email: ALEX_EMAIL,
          name: "Alex Kim",
          lastCallAt: EARLIER_AT,
        },
      },
    },
  });

  return earlierCallId;
});

describe("circleRelationshipsFor", () => {
  it.effect("tells a circle member what the circle knows about a typed guest", () =>
    Effect.gen(function* () {
      state.extrasEnabled = true;

      const earlierCallId = yield* seedNorthwind;
      const { relationships } = yield* circleRelationshipsFor({
        auth: FABIA_AUTH,
        teamId: ALL_HANDS_TEAM_ID,
        emails: [ALEX_EMAIL, "someone@elsewhere.example"],
      });

      expect(relationships).toHaveLength(1);
      expect(relationships[0]).toMatchObject({ name: "Northwind" });
      expect(relationships[0]?.contacts).toMatchObject([
        {
          email: ALEX_EMAIL,
          lastCall: { callId: earlierCallId },
          members: [{ memberId: FABIA_MEMBER_ID, callCount: 1 }],
        },
      ]);
    }).pipe(provide),
  );

  it.effect("refuses someone outside the circle and reads nothing with extras off", () =>
    Effect.gen(function* () {
      state.extrasEnabled = true;

      yield* seedNorthwind;

      const refused = yield* circleRelationshipsFor({
        auth: FABIA_AUTH,
        teamId: BRUNO_TEAM_ID,
        emails: [ALEX_EMAIL],
      }).pipe(Effect.flip);

      state.extrasEnabled = false;

      const quiet = yield* circleRelationshipsFor({
        auth: FABIA_AUTH,
        teamId: ALL_HANDS_TEAM_ID,
        emails: [ALEX_EMAIL],
      });

      expect(refused).toMatchObject({
        _tag: "CallRelationshipsDeniedError",
        teamId: BRUNO_TEAM_ID,
      });
      expect(quiet).toStrictEqual({ relationships: [] });
    }).pipe(provide),
  );
});

describe("callRelationshipsFor", () => {
  it.effect("maps the call's known guests to what the circle knows about them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      state.extrasEnabled = true;

      const earlierCallId = yield* seedNorthwind;
      const callId = createId();
      const alexIdentity = `guest:${createId()}`;

      yield* seedCall({ callId, status: "live", startedAt: new Date("2026-09-29T14:00:00.000Z") });
      yield* db.callParticipant.createMany({
        data: [
          {
            callId,
            kind: "guest",
            identity: alexIdentity,
            guestName: "Alex Kim",
            guestEmail: "Alex@Northwind.example",
            present: true,
          },
          {
            callId,
            kind: "guest",
            identity: `guest:${createId()}`,
            guestName: "Priya",
            guestEmail: "priya@elsewhere.example",
            present: true,
          },
        ],
      });

      const found = yield* callRelationshipsFor({ auth: FABIA_AUTH, callId });

      expect(found.guests).toStrictEqual([{ identity: alexIdentity, email: ALEX_EMAIL }]);
      expect(found.relationships[0]?.contacts[0]?.lastCall?.callId).toBe(earlierCallId);
    }).pipe(provide),
  );

  it.effect("refuses someone outside the call's circle", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", teamId: BRUNO_TEAM_ID, startedAt: new Date(0) });

      const error = yield* callRelationshipsFor({ auth: FABIA_AUTH, callId }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", callId, reason: "notMember" });
    }).pipe(provide),
  );
});
