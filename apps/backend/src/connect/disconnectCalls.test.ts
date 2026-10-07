import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { DiscordEmulatorTestLayer } from "@reintersect/effect/test/discordEmulator";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { createHostConnection, disconnectPeer } from "./peers";
import { EncryptionTestLayer, makeSlackFake } from "./slackTestFixtures";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  seedHostCircle,
  seedSlackPeer,
} from "./testFixtures";
import { seedViewCall, seedViewMirror } from "./viewCallFixtures";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  DiscordEmulatorTestLayer,
);

const SCHEDULED_AT = new Date("2026-10-01T09:00:00.000Z");

const seedConversation = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.create({
      data: {
        id: createId(),
        authorId: BRUNO_MEMBER_ID,
        teamId,
        title: textDocument("Quarterly planning"),
        content: textDocument("Agenda to follow."),
      },
      select: { id: true },
    }),
  );

const seedScheduledCallsOnBothSides = Effect.gen(function* () {
  const db = yield* PrismaService;

  const hostTeamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
  const peerTeamId = yield* seedHostCircle([], SANDBOX_ORG_ID);
  const { connection, hostPeerId } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId: hostTeamId,
    backfill: "days30",
  });
  const reintersectPeerId = createId();

  yield* db.teamConnectionPeer.create({
    data: {
      id: reintersectPeerId,
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: peerTeamId,
      organizationId: SANDBOX_ORG_ID,
      displayName: "Sandbox",
    },
  });

  const slackPeerId = yield* seedSlackPeer({ connectionId: connection.id });
  const original = yield* seedConversation(hostTeamId);
  const copy = yield* seedConversation(peerTeamId);
  const hostCall = yield* seedViewCall({
    teamId: hostTeamId,
    postId: original.id,
    status: "scheduled",
    createdAt: SCHEDULED_AT,
  });
  const peerCall = yield* seedViewCall({
    teamId: peerTeamId,
    postId: copy.id,
    status: "scheduled",
    createdAt: SCHEDULED_AT,
  });
  const mirror = yield* seedViewMirror({
    teamId: peerTeamId,
    postId: copy.id,
    originPeerId: hostPeerId,
    originCallId: hostCall.id,
    status: "scheduled",
    createdAt: SCHEDULED_AT,
    people: [],
  });

  return {
    connectionId: connection.id,
    peerIds: [reintersectPeerId, slackPeerId],
    callIds: [hostCall.id, peerCall.id],
    mirrorId: mirror.id,
  };
});

interface CallStateOptions {
  readonly callIds: ReadonlyArray<string>;
  readonly mirrorId: string;
}

const callState = ({ callIds, mirrorId }: CallStateOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return {
      calls: yield* db.call.findMany({
        where: { id: { in: [...callIds] } },
        orderBy: { id: "asc" },
      }),
      mirror: yield* db.connectCallMirror.findUnique({ where: { id: mirrorId } }),
    };
  });

describe("disconnecting connected circles", () => {
  it.effect("leaves scheduled calls and their mirrors exactly as they were", () =>
    Effect.gen(function* () {
      const seeded = yield* seedScheduledCallsOnBothSides;
      const before = yield* callState(seeded);

      yield* Effect.forEach(
        seeded.peerIds,
        (peerId) =>
          disconnectPeer({
            connectionId: seeded.connectionId,
            peerId,
            by: "host",
            paid: BRUNO_PAID,
          }),
        { discard: true },
      );

      const after = yield* callState(seeded);

      expect(Array.map(after.calls, ({ status }) => status)).toStrictEqual([
        "scheduled",
        "scheduled",
      ]);
      expect(after.mirror?.status).toBe("scheduled");
      expect(after).toStrictEqual(before);
    }).pipe(Effect.provide(TestLayer)),
  );
});
