import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { placeMessage } from "#connect/slack/burst";
import {
  CONNECTION_ID,
  HOST_PEER_ID,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const MESSAGE_TS = "1790000000.000100";

const place = (targetPeerId: string, provisionalTitle: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const delivery = yield* db.connectDelivery.create({
      data: {
        connectionId: CONNECTION_ID,
        sourcePeerId: SLACK_PEER_ID,
        targetPeerId,
        objectKind: "post",
        op: "insert",
        sourceRowId: MESSAGE_TS,
        sourceRootId: MESSAGE_TS,
      },
    });
    const sourcePeer = yield* loadPeer(SLACK_PEER_ID);
    const targetPeer = yield* loadPeer(targetPeerId);

    return yield* db.$transaction(
      Effect.gen(function* () {
        const tx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(Effect.orDie);

        return yield* placeMessage({
          context: {
            tx,
            delivery,
            sourcePeer,
            targetPeer,
            connection: {
              id: CONNECTION_ID,
              hostPeerId: HOST_PEER_ID,
              createdByMemberId: null,
              linkNonce: "nonce",
            },
            originOrgName: "Acme",
            slack: {
              channelId: "C123",
              installation: {
                id: "installation",
                botUserId: "UBOT",
                slackTeamName: "Acme",
              },
              token: Redacted.make("xoxb-test"),
            },
          },
          message: {
            ts: MESSAGE_TS,
            threadTs: Option.none(),
            user: "U1",
            text: "Shipping on Thursday.",
            blocks: [],
            fileIds: [],
            createdAt: new Date(NOW),
          },
          provisionalTitle,
        });
      }),
    );
  });

describe("placeMessage", () => {
  it.effect("locks the Slack peer without conflicting with key-share foreign key checks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;

      const queryRaw = vi.spyOn(db, "$queryRaw");
      const placement = yield* place(HOST_PEER_ID, "Shipping on Thursday.");
      const locks = [...queryRaw.mock.calls];

      queryRaw.mockRestore();

      expect(locks).toEqual([
        [
          expect.objectContaining({
            sql: 'SELECT "id" FROM "TeamConnectionPeer" WHERE "id" = ? FOR NO KEY UPDATE',
            values: [SLACK_PEER_ID],
          }),
        ],
      ]);
      expect(placement).toMatchObject({
        _tag: "Conversation",
        anchorTs: MESSAGE_TS,
        title: "Shipping on Thursday.",
        opened: true,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hands a later peer the current title without growing the burst again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* place(HOST_PEER_ID, "Shipping on Thursday.");

      const anchor = yield* db.connectReplica.findFirstOrThrow({
        where: { peerId: SLACK_PEER_ID, slackTs: MESSAGE_TS },
        select: { id: true, burstState: true },
      });

      yield* db.connectReplica.update({
        where: { id: anchor.id },
        data: {
          burstState: {
            anchorTs: MESSAGE_TS,
            memberTs: [MESSAGE_TS],
            openUntil: new Date(NOW + 600_000).toISOString(),
            title: "shipping thursday",
            acknowledged: true,
          },
        },
      });

      const later = yield* place(TARGET_PEER_ID, "Shipping on Thursday.");

      expect(anchor.burstState).toEqual({
        anchorTs: MESSAGE_TS,
        memberTs: [MESSAGE_TS],
        openUntil: new Date(NOW + 600_000).toISOString(),
        title: "Shipping on Thursday.",
        acknowledged: false,
      });
      expect(later).toMatchObject({
        _tag: "Conversation",
        title: "shipping thursday",
        opened: false,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
