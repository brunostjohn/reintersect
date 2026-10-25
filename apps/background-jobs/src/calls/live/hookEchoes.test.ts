import type { ListenerCall, OnGuestJoinedOptions, RoomSession } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Stream } from "effect";
import { makeGuestGreeter } from "./hookEchoes";
import { CallLiveHooks, QUIET_MINUTE } from "./hooks";

const CALL: ListenerCall = {
  callId: "call_live_1",
  roomName: "call_call_live_1",
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_live_1",
  teamSlug: "product",
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
};

const SESSION: RoomSession = {
  events: Stream.empty,
  publish: () => Effect.void,
  remoteIdentities: Effect.succeed([]),
};

const SAM_ROW = {
  id: "participant_sam",
  kind: "guest" as const,
  guestName: "Sam Lee",
  guestEmail: "sam@acme.com",
  invite: { email: "sam@acme.com" },
  actor: null,
};

const greetedWith = (row: typeof SAM_ROW & { readonly emailVerifiedAt: Date | null }) => {
  const asked: OnGuestJoinedOptions[] = [];
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      callParticipant: { findUnique: () => Effect.succeed(row) },
    } as never),
    Layer.succeed(CallLiveHooks, {
      onSegment: () => Effect.succeedNone,
      onMinute: () => Effect.succeed(QUIET_MINUTE),
      onGuestJoined: (options) =>
        Effect.sync(() => {
          asked.push(options);

          return Option.none();
        }),
    }),
  );

  return Effect.gen(function* () {
    const { greet } = yield* makeGuestGreeter({ call: CALL, session: SESSION });

    yield* greet("guest:participant_sam");

    return Array.map(asked, ({ email, verified }) => ({ email, verified }));
  }).pipe(Effect.provide(layer));
};

describe("makeGuestGreeter", () => {
  it.effect(
    "marks a link guest who typed a known email as unverified, so no history is recalled",
    () =>
      Effect.gen(function* () {
        expect(yield* greetedWith({ ...SAM_ROW, emailVerifiedAt: null })).toStrictEqual([
          { email: "sam@acme.com", verified: false },
        ]);
      }),
  );

  it.effect("marks a guest who entered on their sent invite as verified", () =>
    Effect.gen(function* () {
      expect(
        yield* greetedWith({ ...SAM_ROW, emailVerifiedAt: new Date("2026-09-22T10:01:00.000Z") }),
      ).toStrictEqual([{ email: "sam@acme.com", verified: true }]);
    }),
  );
});
