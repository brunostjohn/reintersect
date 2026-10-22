import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { SyncUserMembersToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncUserMembersToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";
import { filterExcludingIds } from "./filters";
import { loadUserMemberDocuments } from "./memberDocuments";

export const syncUserMembersToMeilisearch = Effect.fn("SyncUserMembersToMeilisearchJob.run")(
  function* ({ userId }: { userId: string }) {
    const db = yield* PrismaService;
    const meilisearch = yield* MeilisearchService;
    const searchSync = yield* SearchSyncScheduler;

    const memberDocuments = yield* loadUserMemberDocuments(userId);
    const authoredPosts = yield* db.teamMessageBoardPost.findMany({
      where: { author: { member: { userId } } },
      select: { id: true },
    });

    yield* meilisearch.members.addDocuments(memberDocuments).pipe(
      Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid)),
      Effect.when(() => memberDocuments.length > 0),
    );

    yield* Effect.forEach(authoredPosts, ({ id }) => searchSync.schedulePostSync(id), {
      discard: true,
    });

    const deleteTask = yield* meilisearch.members.deleteDocuments({
      filter: filterExcludingIds(
        `userId = "${userId}"`,
        memberDocuments.map(({ id }) => id),
      ),
    });
    yield* meilisearch.waitForTask(deleteTask.taskUid);
  },
);

export const SyncUserMembersToMeilisearch = implementJob(SyncUserMembersToMeilisearchDefinition, {
  run: syncUserMembersToMeilisearch,
});
