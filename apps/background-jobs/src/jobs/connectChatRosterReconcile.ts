import { PrismaService } from "@reintersect/database";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Clock, Duration, Effect } from "effect";
import { ConnectChatRosterScheduling } from "#connect/chat/rosterScheduling";
import { ConnectChatRosterReconcileDefinition } from "#jobDefinitions/connectChatRosterReconcile";
import { implementJob } from "#lib/jobs/index";

const ROSTER_RECONCILE_KEY_BUCKET = Duration.hours(1);

const ROSTER_RECONCILE_CONCURRENCY = 8;

export const ConnectChatRosterReconcile = implementJob(ConnectChatRosterReconcileDefinition, {
  run: Effect.fn("ConnectChatRosterReconcileJob.run")(function* ({ unsyncedOnly }) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectChatRosterScheduling;

    const nowMs = yield* Clock.currentTimeMillis;
    const bucket = Math.floor(nowMs / Duration.toMillis(ROSTER_RECONCILE_KEY_BUCKET));
    const peers = yield* db.teamConnectionPeer.findMany({
      where: {
        kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
        status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
        rosterFrozenAt: null,
        rosterSyncedAt: unsyncedOnly ? null : undefined,
      },
      select: { id: true },
    });

    yield* Effect.forEach(
      peers,
      ({ id }) => scheduling.sync({ peerId: id, key: `${id}-reconcile-${bucket}` }),
      { concurrency: ROSTER_RECONCILE_CONCURRENCY, discard: true },
    );

    yield* Effect.annotateCurrentSpan({ unsyncedOnly, peers: peers.length });
    yield* Effect.logInfo("Scheduled chat roster syncs", { unsyncedOnly, peers: peers.length });
  }),
});
