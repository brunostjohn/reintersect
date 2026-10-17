import type { ListenerCall, RoomPublishOptions, RoomSession } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CALL_HEADLINE_TOPIC } from "@reintersect/effect/schema/callLive";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Stream, TestClock } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { cleanHeadline, clipAtWord, keepHeadline } from "#calls/live/headline";
import { readHeadline } from "#calls/live/headlineStore";

const NOW_MS = Date.parse("2026-09-22T10:05:00.000Z");
const PREVIOUS = Option.some({ text: "on the roadmap", atMs: 60_000 });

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

  it("refuses a line that names someone or says nothing", () => {
    expect(clean("Nadia's billing question")).toBeNull();
    expect(clean("what Bruno promised")).toBeNull();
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

describe("clipAtWord", () => {
  it("leaves a short line alone and cuts a long one at a word without trailing punctuation", () => {
    expect(clipAtWord("pricing tiers", 60)).toBe("pricing tiers");
    expect(clipAtWord("send the deck, then the pricing page", 16)).toBe("send the deck");
  });
});

describe("keepHeadline", () => {
  it.effect(
    "stores the new line, writes it on the call and sends it to the members only",
    () => {
      const callId = "headline-written";
      const { session, published } = makeSession();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);
        yield* seedCall({ callId, status: "live" });

        const next = yield* keepHeadline({
          call: callFor(callId),
          session,
          nowMs: 120_000,
          text: "on the pricing page now",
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
      }).pipe(Effect.provide(CallTestLayer));
    },
    { timeout: 60_000 },
  );

  it.effect("keeps the previous line when the call can't be written", () => {
    const { session, published } = makeSession();

    return Effect.gen(function* () {
      const kept = yield* keepHeadline({
        call: callFor("headline-kept"),
        session,
        nowMs: 120_000,
        text: "on the pricing page now",
        previous: PREVIOUS,
      });

      expect(kept).toStrictEqual(PREVIOUS);
      expect(published).toEqual([]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          RedisTestLayer,
          Layer.succeed(PrismaService, {
            call: { updateMany: () => Effect.dieMessage("database down") },
          } as never),
        ),
      ),
    );
  });
});
