import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { loadTrackParticipant } from "#calls/live/listenerLoad";

interface SeedGuestOptions {
  readonly callId: string;
  readonly personId: string | null;
  readonly enrollsVoice: boolean;
}

const seedGuest = Effect.fn("test.listenerLoad.seedGuest")(function* ({
  callId,
  personId,
  enrollsVoice,
}: SeedGuestOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.callParticipant.create({
    data: {
      id,
      callId,
      kind: "guest",
      identity: `guest:${id}`,
      guestName: "Sam Lee",
      guestEmail: "sam@acme.com",
      personId,
      enrollsVoice,
    },
  });

  return `guest:${id}`;
});

const ownerOf = (callId: string, identity: string) =>
  loadTrackParticipant({ callId, identity }).pipe(
    Effect.map((participant) => Option.flatMap(participant, ({ owner }) => owner)),
  );

describe("loadTrackParticipant", () => {
  it.effect(
    "gives members and guests their own entry linked to a Person a voice owner, and nobody else",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* seedCall({ callId, status: "live" });

        const sam = yield* db.person.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "external",
            name: "Sam Lee",
            normalizedName: "sam lee",
            email: "sam@acme.com",
            domain: "acme.com",
          },
        });
        const linked = yield* seedGuest({ callId, personId: sam.id, enrollsVoice: true });
        const named = yield* seedGuest({ callId, personId: sam.id, enrollsVoice: false });
        const unlinked = yield* seedGuest({ callId, personId: null, enrollsVoice: false });

        expect(yield* ownerOf(callId, `member:${BRUNO_MEMBER_ID}`)).toStrictEqual(
          Option.some({ kind: "member", memberId: BRUNO_MEMBER_ID }),
        );
        expect(yield* ownerOf(callId, linked)).toStrictEqual(
          Option.some({ kind: "guest", personId: sam.id }),
        );
        expect(yield* ownerOf(callId, named)).toStrictEqual(Option.none());
        expect(yield* ownerOf(callId, unlinked)).toStrictEqual(Option.none());
        expect(yield* ownerOf(callId, `guest:${callId}-guest`)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 120_000 },
  );
});
