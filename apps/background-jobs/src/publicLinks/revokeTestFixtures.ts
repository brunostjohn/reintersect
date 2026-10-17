import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { CallSchedulingTestLayer } from "#testFixtures/callScheduling";

export const SHARED_AT = new Date("2026-10-01T09:00:00Z");

export const SWITCHED_OFF_AT = new Date("2026-10-02T09:00:00Z");

export const SHARED_LATER_AT = new Date("2026-10-03T09:00:00Z");

export const STALE_AT = new Date("2026-01-01T00:00:00Z");

export const POST_LINK = { kind: "post", token: "P".repeat(43) } as const;

export const DECISION_LINK = { kind: "decision", token: "D".repeat(43) } as const;

export const LATER_LINK = { kind: "agentChat", token: "L".repeat(43) } as const;

export const OTHER_WORKSPACE_LINK = { kind: "agentChat", token: "O".repeat(43) } as const;

export const RevokeTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  CallSchedulingTestLayer,
  BackgroundJobsTestLayer,
);

interface CallRowOptions {
  readonly id: string;
  readonly organizationId: string;
  readonly sharedAt: Date;
}

const callRow = ({ id, organizationId, sharedAt }: CallRowOptions) => ({
  id,
  organizationId,
  teamId: ALL_HANDS_TEAM_ID,
  postId: ALL_HANDS_DISCUSSION_POST_ID,
  createdById: BRUNO_MEMBER_ID,
  status: "ended" as const,
  shareToken: `join-${id}`,
  roomName: `room-${id}`,
  recapShareToken: `recap-${id}`,
  recapSharedAt: sharedAt,
  recapSharedById: BRUNO_MEMBER_ID,
  updatedAt: STALE_AT,
});

export const seedSharedPages = Effect.gen(function* () {
  const db = yield* PrismaService;

  const postLink = {
    organizationId: REINTERSECT_ORG_ID,
    teamId: ALL_HANDS_TEAM_ID,
    postId: ALL_HANDS_DISCUSSION_POST_ID,
    title: "Launch plan",
    createdById: BRUNO_MEMBER_ID,
    snapshotAt: SHARED_AT,
    createdAt: SHARED_AT,
  };
  const chatLink = { title: "", createdById: BRUNO_MEMBER_ID };

  yield* db.publicLink.createMany({
    data: [
      { ...postLink, ...POST_LINK },
      { ...postLink, ...DECISION_LINK },
      {
        ...chatLink,
        ...LATER_LINK,
        organizationId: REINTERSECT_ORG_ID,
        snapshotAt: SHARED_LATER_AT,
        createdAt: SHARED_LATER_AT,
      },
      {
        ...chatLink,
        ...OTHER_WORKSPACE_LINK,
        organizationId: SANDBOX_ORG_ID,
        snapshotAt: SHARED_AT,
        createdAt: SHARED_AT,
      },
    ],
  });
  yield* db.call.createMany({
    data: [
      callRow({ id: "call-shared", organizationId: REINTERSECT_ORG_ID, sharedAt: SHARED_AT }),
      callRow({ id: "call-late", organizationId: REINTERSECT_ORG_ID, sharedAt: SHARED_LATER_AT }),
      callRow({ id: "call-elsewhere", organizationId: SANDBOX_ORG_ID, sharedAt: SHARED_AT }),
    ],
  });
});
