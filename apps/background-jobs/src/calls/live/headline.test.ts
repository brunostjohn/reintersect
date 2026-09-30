import type {
  ListenerCall,
  LiveTranscriptSegment,
  RoomPublishOptions,
  RoomSession,
} from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CALL_HEADLINE_TOPIC } from "@reintersect/effect/schema";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Effect, Fiber, Layer, Option, Stream, TestClock } from "effect";
import { GenerateTextError } from "#ai";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { cleanHeadline, refreshHeadline } from "#calls/live/headline";
import { CallHeadlineModel } from "#calls/live/headlineModel";
import { readHeadline } from "#calls/live/headlineStore";

const NOW_MS = Date.parse("2026-09-22T10:05:00.000Z");
const PREVIOUS = Option.some({ text: "on the roadmap", atMs: 60_000 });

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const callFor = (callId: string): ListenerCall => ({
  callId,
  roomName: `call_${callId}`,
  organizationId: "organization",
  teamId: "team",
  postId: `${callId}-post`,
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: "user",
});

const line = (text: string): LiveTranscriptSegment => ({
  id: `segment-${text.length}`,
  seq: 1,
  participantIdentity: `member:${BRUNO_MEMBER_ID}`,
  name: "Bruno Turek",
  startMs: 100_000,
  endMs: 102_000,
  text,
  final: true,
  participantId: "participant-bruno",
  listenSessionId: "session-1",
  trackSid: "TR_bruno_mic",
  transcriptVersion: 1,
});

const makeSession = () => {
  const published: RoomPublishOptions[] = [];

  const session: RoomSession = {
    events: Stream.empty,
    publish: (options) => Effect.sync(() => void published.push(options)),
    remoteIdentities: Effect.succeed([
      { identity: `member:${BRUNO_MEMBER_ID}`, kind: "member", microphone: true },
      { identity: "guest:participant-9", kind: "guest", microphone: true },
    ]),
  };

  return { session, published };
};

const modelLayer = (generate: (prompt: string) => Effect.Effect<string, GenerateTextError>) =>
  Layer.succeed(CallHeadlineModel, { generate }).pipe(Layer.provideMerge(CallTestLayer));

const clean = (text: string) =>
  cleanHeadline({ text, names: ["Bruno Turek", "Nadia"] }).pipe(Option.getOrNull);

describe("cleanHeadline", () => {
  it("drops quotes, the trailing period and the capital at the start", () => {
    expect(clean('"On the pricing page now."')).toBe("on the pricing page now");
  });

  it("keeps an acronym at the start and reads only the first line", () => {
    expect(clean("SSO rollout for enterprise\nBecause they asked")).toBe(
      "SSO rollout for enterprise",
    );
  });

  it("cuts a long line at a word inside sixty characters", () => {
    const cleaned = clean(
      "planning the October launch of the new billing page and the annual toggle",
    );

    expect(cleaned).toBe("planning the October launch of the new billing page and the");
    expect(cleaned?.length).toBeLessThanOrEqual(60);
  });

  it("refuses a line that names someone or declines", () => {
    expect(clean("Nadia's billing question")).toBeNull();
    expect(clean("what Bruno promised")).toBeNull();
    expect(clean("NO_HEADLINE")).toBeNull();
    expect(clean("   ")).toBeNull();
  });

  it("keeps a line whose common words match a member's first name in lower case", () => {
    const names = ["Will Byrne", "May", "Mark"];
    const cleanFor = (text: string) => cleanHeadline({ text, names }).pipe(Option.getOrNull);

    expect(cleanFor("what we will ship in may")).toBe("what we will ship in may");
    expect(cleanFor("how to mark invoices as paid")).toBe("how to mark invoices as paid");
    expect(cleanFor("Mark's invoice backlog")).toBeNull();
    expect(cleanFor("the pricing page May owns")).toBeNull();
  });
});

describe("refreshHeadline", () => {
  it.effect(
    "stores the new line, writes it on the call and sends it to the members only",
    () => {
      const callId = "headline-written";
      const { session, published } = makeSession();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);
        yield* seedCall({ callId, status: "live" });

        const next = yield* refreshHeadline({
          call: callFor(callId),
          session,
          nowMs: 120_000,
          segments: [line("Let's look at the pricing page tiers.")],
          names: ["Nadia"],
          previous: PREVIOUS,
        });
        const call = yield* db.call.findUniqueOrThrow({
          where: { id: callId },
          select: { liveHeadline: true, liveHeadlineAt: true },
        });

        expect(next).toStrictEqual(Option.some({ text: "on the pricing page now", atMs: 120_000 }));
        expect(yield* readHeadline(callId)).toStrictEqual(next);
        expect(call).toEqual({
          liveHeadline: "on the pricing page now",
          liveHeadlineAt: new Date(NOW_MS),
        });
        expect(published).toEqual([
          {
            topic: CALL_HEADLINE_TOPIC,
            payload: { text: "on the pricing page now", atMs: 120_000 },
            destinationIdentities: [`member:${BRUNO_MEMBER_ID}`],
          },
        ]);
      }).pipe(Effect.provide(modelLayer(() => Effect.succeed("On the pricing page now."))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the previous line when the model fails or names a person",
    () => {
      const callId = "headline-kept";
      const { session, published } = makeSession();
      const replies = [
        Effect.fail(new GenerateTextError({})),
        Effect.succeed("what Bruno promised"),
      ];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId, status: "live" });

        const options = {
          call: callFor(callId),
          session,
          nowMs: 120_000,
          segments: [line("Bruno promised the invoices.")],
          names: [],
          previous: PREVIOUS,
        };
        const failed = yield* refreshHeadline(options);
        const named = yield* refreshHeadline(options);
        const call = yield* db.call.findUniqueOrThrow({
          where: { id: callId },
          select: { liveHeadline: true },
        });

        expect([failed, named]).toStrictEqual([PREVIOUS, PREVIOUS]);
        expect(yield* readHeadline(callId)).toStrictEqual(Option.none());
        expect(call.liveHeadline).toBeNull();
        expect(published).toEqual([]);
      }).pipe(
        Effect.provide(
          modelLayer(() => replies.shift() ?? Effect.succeed("never asked a third time")),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the previous line when the model takes longer than four seconds",
    () => {
      const callId = "headline-slow";
      const { session } = makeSession();

      return Effect.gen(function* () {
        yield* seedCall({ callId, status: "live" });

        const refreshing = yield* Effect.fork(
          refreshHeadline({
            call: callFor(callId),
            session,
            nowMs: 120_000,
            segments: [line("The pricing page again.")],
            names: [],
            previous: PREVIOUS,
          }),
        );

        yield* settle;
        yield* TestClock.adjust("4 seconds");

        expect(yield* Fiber.join(refreshing)).toStrictEqual(PREVIOUS);
      }).pipe(Effect.provide(modelLayer(() => Effect.never)));
    },
    { timeout: 60_000 },
  );
});
