import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { settleVoiceParticipant } from "@reintersect/effect/calls";
import { Effect } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";

const seedVoice = Effect.fn("test.seedVoice")(function* (
  voiceIndex: number,
  voiceResolution: "pending" | "labeled",
) {
  const db = yield* PrismaService;

  return yield* db.callParticipant.create({
    data: {
      callId: "settle-call",
      kind: "voice",
      identity: `voice:settle-call-member:${voiceIndex}`,
      deviceParticipantId: "settle-call-member",
      voiceIndex,
      voiceResolution,
    },
    select: { id: true },
  });
});

const readVoice = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callParticipant.findUniqueOrThrow({
      where: { id },
      select: { personId: true, memberId: true, voiceResolution: true },
    }),
  );

describe("settleVoiceParticipant", () => {
  it.effect("gives an accepted voice its person's member and leaves a labeled voice alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedCall({ callId: "settle-call" });
      yield* db.person.create({
        data: {
          id: "person-fabia",
          organizationId: REINTERSECT_ORG_ID,
          kind: "member",
          memberId: FABIA_MEMBER_ID,
          name: "Fabia",
          normalizedName: "fabia",
        },
      });

      const confirmed = yield* seedVoice(0, "pending");
      const auto = yield* seedVoice(1, "pending");
      const labeled = yield* seedVoice(2, "labeled");
      const settle = (participantId: string, resolution: "confirmed" | "auto") =>
        settleVoiceParticipant({
          participantId,
          personId: "person-fabia",
          memberId: FABIA_MEMBER_ID,
          resolution,
          confidence: 0.8,
        });

      expect(yield* settle(confirmed.id, "confirmed")).toBe(true);
      expect(yield* settle(auto.id, "auto")).toBe(true);
      expect(yield* settle(labeled.id, "confirmed")).toBe(false);
      expect(yield* readVoice(confirmed.id)).toEqual({
        personId: "person-fabia",
        memberId: FABIA_MEMBER_ID,
        voiceResolution: "confirmed",
      });
      expect(yield* readVoice(auto.id)).toEqual({
        personId: "person-fabia",
        memberId: FABIA_MEMBER_ID,
        voiceResolution: "auto",
      });
      expect(yield* readVoice(labeled.id)).toEqual({
        personId: null,
        memberId: null,
        voiceResolution: "labeled",
      });
    }).pipe(Effect.provide(CallTestLayer)),
  );
});
