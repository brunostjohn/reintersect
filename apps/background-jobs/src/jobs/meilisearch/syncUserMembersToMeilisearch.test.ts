import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { SearchSyncSchedulerLive } from "@/services/searchSyncScheduler";
import { syncUserMembersToMeilisearch } from "./syncUserMembersToMeilisearch";

const USER_ID = "user-1";
const CREATED_AT = new Date("2026-07-28T00:00:00.000Z");

const makeMembers = (firstName: string | null, lastName: string | null) => [
  {
    id: "member-1",
    userId: USER_ID,
    organizationId: "org-1",
    deactivated: false,
    subtitle: "Mathematician",
    createdAt: CREATED_AT,
    user: {
      email: "ada@example.com",
      firstName,
      image: "avatars/ada.png",
      lastName,
    },
  },
  {
    id: "member-2",
    userId: USER_ID,
    organizationId: "org-2",
    deactivated: true,
    subtitle: null,
    createdAt: CREATED_AT,
    user: {
      email: "ada@example.com",
      firstName,
      image: "avatars/ada.png",
      lastName,
    },
  },
];

const makePrismaLayer = (firstName: string | null = "Ada", lastName: string | null = "Lovelace") =>
  Layer.succeed(PrismaService, {
    member: {
      findMany: vi.fn(() => Effect.succeed(makeMembers(firstName, lastName))),
    },
    teamMessageBoardPost: {
      findMany: vi.fn(() => Effect.succeed([{ id: "post-1" }])),
    },
    teamMessageBoardPostComment: { findMany: vi.fn(() => Effect.succeed([])) },
  } as never);

describe("syncUserMembersToMeilisearch", () => {
  it.effect("replaces every workspace membership and waits for completion", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* syncUserMembersToMeilisearch({ userId: USER_ID });

      expect(yield* meilisearch.getMembers).toEqual({
        added: [
          {
            id: "member-1",
            userId: USER_ID,
            firstName: "Ada",
            lastName: "Lovelace",
            subtitle: "Mathematician",
            avatar: "https://apollo.cdn.reintersect.com/avatars/ada.png",
            orgId: "org-1",
            createdAt: Math.floor(CREATED_AT.getTime() / 1000),
            deactivated: false,
            name: "Ada Lovelace",
            email: "ada@example.com",
          },
          {
            id: "member-2",
            userId: USER_ID,
            firstName: "Ada",
            lastName: "Lovelace",
            subtitle: undefined,
            avatar: "https://apollo.cdn.reintersect.com/avatars/ada.png",
            orgId: "org-2",
            createdAt: Math.floor(CREATED_AT.getTime() / 1000),
            deactivated: true,
            name: "Ada Lovelace",
            email: "ada@example.com",
          },
        ],
        deleted: [],
        deletedByFilter: [
          {
            filter: `userId = "${USER_ID}" AND id NOT IN ["member-1", "member-2"]`,
          },
        ],
        updated: [],
      });
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0]);
      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        expect.objectContaining({
          jobId: "sync-post-to-meilisearch",
          payload: { postId: "post-1" },
        }),
      ]);
      expect((yield* meilisearch.getPosts).added).toEqual([]);
      expect((yield* meilisearch.getComments).added).toEqual([]);
    }).pipe(
      Effect.provide(SearchSyncSchedulerLive),
      Effect.provide(BackgroundJobsTestLayer),
      Effect.provide(Layer.mergeAll(makePrismaLayer(), MeilisearchTestLayer, S3TestLayer)),
    ),
  );

  it.effect("removes stale memberships when the user has no indexable names", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* syncUserMembersToMeilisearch({ userId: USER_ID });

      expect((yield* meilisearch.getMembers).added).toEqual([]);
      expect((yield* meilisearch.getMembers).deletedByFilter).toEqual([
        { filter: `userId = "${USER_ID}"` },
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        expect.objectContaining({
          jobId: "sync-post-to-meilisearch",
          payload: { postId: "post-1" },
        }),
      ]);
    }).pipe(
      Effect.provide(SearchSyncSchedulerLive),
      Effect.provide(BackgroundJobsTestLayer),
      Effect.provide(
        Layer.mergeAll(makePrismaLayer("Ada", null), MeilisearchTestLayer, S3TestLayer),
      ),
    ),
  );
});
