import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { ConnectPeerStateError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { postServerMutators } from "#mutations/server/post";

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const deleteRetro = runMutator(postServerMutators.delete, {
  args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, teamSlug: "all-hands" },
  ctx: fabiaCtx,
}).pipe(Effect.exit);

const shareAllHands = Effect.fn("test.shareAllHands")(function* (ownRole: "host" | "peer") {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
    select: { id: true },
  });
  const own = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: ownRole,
      status: "active",
      teamId: ALL_HANDS_TEAM_ID,
      organizationId: REINTERSECT_ORG_ID,
      displayName: "Reintersect",
    },
    select: { id: true },
  });
  const partner = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: ownRole === "host" ? "peer" : "host",
      status: "active",
      organizationId: SANDBOX_ORG_ID,
      displayName: "Acme",
    },
    select: { id: true },
  });
  const object = yield* db.connectObject.create({
    data: {
      connectionId: connection.id,
      originPeerId: partner.id,
      originRowId: "acme-launch-retro",
      kind: "post",
    },
    select: { id: true },
  });

  yield* db.connectReplica.create({
    data: { objectId: object.id, peerId: own.id, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
  });
});

const retroExists = Effect.flatMap(PrismaService, (db) =>
  db.teamMessageBoardPost
    .count({ where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } })
    .pipe(Effect.map((count) => count > 0)),
);

describe("deleting a conversation in a chat circle shared with another workspace", () => {
  it.effect(
    "refuses on the guest, where only the host may delete a conversation that crossed",
    Effect.fn(
      function* () {
        yield* shareAllHands("peer");

        expect(yield* deleteRetro).toEqual(
          Exit.fail(new ConnectPeerStateError({ expected: "host" })),
        );
        expect(yield* retroExists).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets the host delete it",
    Effect.fn(
      function* () {
        yield* shareAllHands("host");

        expect(Exit.isSuccess(yield* deleteRetro)).toBe(true);
        expect(yield* retroExists).toBe(false);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
