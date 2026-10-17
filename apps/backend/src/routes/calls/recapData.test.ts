import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { generateShareToken, issueRecapToken } from "@reintersect/effect/calls";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall, seedGuest } from "./callTestFixtures";
import { recordCallRecapOpen } from "./recapData";

const NOW_MS = Date.parse("2026-09-23T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60_000;

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch moves to Thursday",
  overview: { text: "The team agreed to launch on Thursday.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [{ owner: "g1", text: "Send the partner brief.", due: null, cites: ["s0"] }],
  topics: [
    {
      title: "Launch date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Launch on Thursday.", cites: ["s0"] }],
    },
  ],
};

const seedRecap = Effect.fn("test.seedRecap")(function* (summary: CallSummary | null = SUMMARY) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, status: "ended", startedAt: new Date(NOW_MS - DAY_MS) });
  yield* db.call.update({
    where: { id: callId },
    data: {
      processingStatus: summary === null ? "failed" : "ready",
      summary: summary ?? undefined,
    },
  });
  yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${BRUNO_MEMBER_ID}`,
      memberId: BRUNO_MEMBER_ID,
      firstJoinedAt: new Date(NOW_MS - DAY_MS),
    },
  });

  const guest = yield* seedGuest({ callId, guestName: "Greta Guest" });
  const invite = yield* db.callInvite.create({
    data: { callId, email: "greta@example.com", invitedById: BRUNO_MEMBER_ID },
  });

  yield* db.callParticipant.update({
    where: { id: guest.id },
    data: { inviteId: invite.id, firstJoinedAt: new Date(NOW_MS - DAY_MS + 60_000) },
  });

  const token = yield* issueRecapToken({ inviteId: invite.id, nowMs: NOW_MS });

  return { callId, guestId: guest.id, inviteId: invite.id, token };
});

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

const recapOpenedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;
  return events.filter(({ event }) => event === "call_recap_opened");
});

const shareRecap = Effect.fn("test.shareRecap")(function* (callId: string) {
  const db = yield* PrismaService;

  const shareToken = yield* generateShareToken;

  yield* db.call.update({
    where: { id: callId },
    data: {
      recapShareToken: shareToken,
      recapSharedAt: new Date(NOW_MS),
      recapSharedById: BRUNO_MEMBER_ID,
    },
  });

  return shareToken;
});

describe("recordCallRecapOpen", () => {
  it.effect("records a guest's first open once and ignores later opens", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, inviteId, token } = yield* seedRecap();

      yield* recordCallRecapOpen({ token, nowMs: NOW_MS });
      yield* recordCallRecapOpen({ token, nowMs: NOW_MS + 60_000 });

      const invite = yield* db.callInvite.findUniqueOrThrow({ where: { id: inviteId } });
      const opened = yield* recapOpenedEvents;

      expect(invite.recapOpenedAt?.getTime()).toBe(NOW_MS);
      expect(opened).toHaveLength(1);
      expect(opened[0]?.properties).toMatchObject({ call_id: callId, source: "guest" });
    }).pipe(provideCalls),
  );

  it.effect("counts every open of a shared recap and leaves guest invites untouched", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, inviteId } = yield* seedRecap();
      const shareToken = yield* shareRecap(callId);

      yield* recordCallRecapOpen({ token: shareToken, nowMs: NOW_MS + 40 * DAY_MS });
      yield* recordCallRecapOpen({ token: shareToken, nowMs: NOW_MS + 40 * DAY_MS });

      const invite = yield* db.callInvite.findUniqueOrThrow({ where: { id: inviteId } });
      const opened = yield* recapOpenedEvents;

      expect(invite.recapOpenedAt).toBeNull();
      expect(opened).toHaveLength(2);
      expect(opened[0]?.properties).toMatchObject({ call_id: callId, source: "share" });
    }).pipe(provideCalls),
  );

  it.effect("refuses expired, unknown and unshared tokens without recording anything", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, inviteId, token } = yield* seedRecap();
      const shareToken = yield* shareRecap(callId);

      yield* db.call.update({
        where: { id: callId },
        data: { recapShareToken: null, recapSharedAt: null, recapSharedById: null },
      });

      const expired = yield* recordCallRecapOpen({ token, nowMs: NOW_MS + 31 * DAY_MS }).pipe(
        Effect.flip,
      );
      const unknown = yield* recordCallRecapOpen({ token: "A".repeat(43), nowMs: NOW_MS }).pipe(
        Effect.flip,
      );
      const unshared = yield* recordCallRecapOpen({ token: shareToken, nowMs: NOW_MS }).pipe(
        Effect.flip,
      );
      const invite = yield* db.callInvite.findUniqueOrThrow({ where: { id: inviteId } });

      expect(expired).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "expired" });
      expect(unknown).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "unknown" });
      expect(unshared).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "unknown" });
      expect(invite.recapOpenedAt).toBeNull();
      expect(yield* recapOpenedEvents).toStrictEqual([]);
    }).pipe(provideCalls),
  );

  it.effect("refuses a call whose summary isn't ready", () =>
    Effect.gen(function* () {
      const { token } = yield* seedRecap(null);

      const error = yield* recordCallRecapOpen({ token, nowMs: NOW_MS }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "notReady" });
      expect(yield* recapOpenedEvents).toStrictEqual([]);
    }).pipe(provideCalls),
  );
});
