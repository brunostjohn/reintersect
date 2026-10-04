import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { BetterAuth } from "#services/index";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall, seedGuest } from "./callTestFixtures";
import { loadCallLinkInfo } from "./linkInfo";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return { BetterAuth: Context.GenericTag("@reintersect/backend/BetterAuth") };
});

const SignedOut = Layer.succeed(BetterAuth, {
  session: { get: () => Effect.succeed({ session: null, user: null }) },
} as unknown as BetterAuth);

describe("loadCallLinkInfo", () => {
  it.effect("shows who is in the call with their avatars, none for guests", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const stampedAt = new Date(5000);

      yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });
      yield* db.callParticipant.create({
        data: {
          callId,
          kind: "member",
          identity: `member:${FABIA_MEMBER_ID}`,
          memberId: FABIA_MEMBER_ID,
          present: true,
          lastJoinedAt: new Date(1000),
        },
      });

      const guest = yield* seedGuest({ callId, present: true });
      const fabia = yield* db.member.findUniqueOrThrow({
        where: { id: FABIA_MEMBER_ID },
        select: { userId: true },
      });

      yield* db.user.update({
        where: { id: fabia.userId },
        data: { image: "avatars/fabia.png", imageTransformedAt: stampedAt },
      });

      const info = yield* loadCallLinkInfo(`${callId}-share`).pipe(Effect.provide(SignedOut));

      expect(info.memberPath).toBeNull();
      expect(Object.keys(info).sort()).toEqual([
        "memberPath",
        "present",
        "scheduledFor",
        "status",
        "title",
        "workspaceName",
      ]);
      expect(info.present).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            identity: `member:${FABIA_MEMBER_ID}`,
            image: "avatars/fabia.png",
            imageTransformedAt: stampedAt.getTime(),
          }),
          expect.objectContaining({
            identity: guest.identity,
            image: null,
            imageTransformedAt: null,
          }),
        ]),
      );
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );

  it.effect("reports a link into a read-only connected copy as ended", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });

      const connection = yield* db.teamConnection.create({
        data: { status: "active", secret: { create: { linkNonce: createId() } } },
      });

      yield* db.teamConnectionPeer.create({
        data: {
          connectionId: connection.id,
          kind: "reintersect",
          role: "peer",
          status: "disconnected",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Acme",
        },
      });

      const error = yield* loadCallLinkInfo(`${callId}-share`).pipe(
        Effect.provide(SignedOut),
        Effect.flip,
      );

      expect(error).toMatchObject({ _tag: "CallLinkInvalidError", reason: "ended" });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer)),
  );
});
