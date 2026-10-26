import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Duration, Effect } from "effect";
import { seedCuid } from "./ids";

export const SEED_COUNTERPART_IDS = {
  call: seedCuid("seedact-counterpart-call"),
  promise: seedCuid("seedact-counterpart-promise"),
};

const HOUR = Duration.toMillis(Duration.hours(1));

export const seedCounterpartOverduePromise = Effect.fn("seed.activity.counterpartPromise")(
  function* (now: number) {
    const db = yield* PrismaService;

    const endedAt = new Date(now - 72 * HOUR);

    yield* db.call.upsert({
      where: { id: SEED_COUNTERPART_IDS.call },
      create: {
        id: SEED_COUNTERPART_IDS.call,
        organizationId: REINTERSECT_ORG_ID,
        createdById: AUSTIN_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        title: "Northwind security review",
        shareToken: seedCuid("seedact-counterpart-share"),
        roomName: seedCuid("seedact-counterpart-room"),
        status: "ended",
        createdAt: new Date(endedAt.getTime() - HOUR),
        startedAt: new Date(endedAt.getTime() - HOUR),
        endedAt,
      },
      update: {},
    });
    yield* db.agentMemory.upsert({
      where: { id: SEED_COUNTERPART_IDS.promise },
      create: {
        id: SEED_COUNTERPART_IDS.promise,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "circle",
        scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
        teamId: ALL_HANDS_TEAM_ID,
        kind: "commitment",
        text: "Maya (Northwind) will send the SOC 2 Type II report",
        contentHash: SEED_COUNTERPART_IDS.promise,
        tag: COUNTERPART_PROMISE_TAG,
        dueAt: new Date(Math.floor(now / HOUR) * HOUR - 36 * HOUR),
        provenance: {
          create: {
            sourceKind: "call",
            sourceKey: `call:${SEED_COUNTERPART_IDS.call}:v1:s4`,
            callId: SEED_COUNTERPART_IDS.call,
            callTranscriptVersion: 1,
            callSegmentSeq: 4,
            observedAt: new Date(endedAt.getTime() - 30 * 60_000),
          },
        },
      },
      update: { keptAt: null },
    });

    return { callId: SEED_COUNTERPART_IDS.call, memoryId: SEED_COUNTERPART_IDS.promise };
  },
);
