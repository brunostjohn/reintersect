import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  CallRoutesTestLayer,
  CallsConfigProvider,
  FABIA_AUTH,
  seedCall,
  seedGuest,
} from "./callTestFixtures";
import { endCallAsMember } from "./memberEnd";

const authFor = (memberId: string) => ({
  ...FABIA_AUTH,
  member: { ...FABIA_AUTH.member, id: memberId },
});

interface SeedMemberOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly present: boolean;
}

const seedMember = Effect.fn("test.seedMember")(function* ({
  callId,
  memberId,
  present,
}: SeedMemberOptions) {
  const db = yield* PrismaService;

  return yield* db.callParticipant.create({
    data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present },
  });
});

const seedLiveCall = Effect.fn("test.seedLiveCall")(function* (
  present: ReadonlyArray<SeedMemberOptions["memberId"]>,
) {
  const callId = createId();

  yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
  yield* Effect.forEach(present, (memberId) => seedMember({ callId, memberId, present: true }));

  return callId;
});

const callStatus = Effect.fn("test.callStatus")(function* (callId: string) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

  return call.status;
});

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

describe("endCallAsMember", () => {
  it.effect("lets the starter end a call while other members are present", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCall([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);

      yield* endCallAsMember({ callId, auth: authFor(BRUNO_MEMBER_ID) });

      expect(yield* callStatus(callId)).toBe("ended");
    }).pipe(provide),
  );

  it.effect("clears the live headline when the call ends", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = yield* seedLiveCall([BRUNO_MEMBER_ID]);

      yield* db.call.update({
        where: { id: callId },
        data: { liveHeadline: "the pricing page", liveHeadlineAt: new Date(0) },
      });
      yield* endCallAsMember({ callId, auth: authFor(BRUNO_MEMBER_ID) });

      expect(
        yield* db.call.findUniqueOrThrow({
          where: { id: callId },
          select: { liveHeadline: true, liveHeadlineAt: true },
        }),
      ).toStrictEqual({ liveHeadline: null, liveHeadlineAt: null });
    }).pipe(provide),
  );

  it.effect("lets a circle admin end a call while other members are present", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCall([AUSTIN_MEMBER_ID, FABIA_MEMBER_ID]);

      yield* endCallAsMember({ callId, auth: authFor(AUSTIN_MEMBER_ID) });

      expect(yield* callStatus(callId)).toBe("ended");
    }).pipe(provide),
  );

  it.effect("lets the last present member end a call that guests are still in", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCall([FABIA_MEMBER_ID]);

      yield* seedGuest({ callId, present: true });
      yield* seedMember({ callId, memberId: AUSTIN_MEMBER_ID, present: false });
      yield* endCallAsMember({ callId, auth: FABIA_AUTH });

      expect(yield* callStatus(callId)).toBe("ended");
    }).pipe(provide),
  );

  it.effect("refuses a member while another member is still present", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCall([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID]);

      const error = yield* endCallAsMember({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", callId, reason: "notAllowed" });
      expect(yield* callStatus(callId)).toBe("live");
    }).pipe(provide),
  );

  it.effect("refuses a member who is not present in the call", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCall([]);

      yield* seedMember({ callId, memberId: FABIA_MEMBER_ID, present: false });

      const error = yield* endCallAsMember({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", callId, reason: "notAllowed" });
      expect(yield* callStatus(callId)).toBe("live");
    }).pipe(provide),
  );
});
