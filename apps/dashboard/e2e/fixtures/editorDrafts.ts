import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { TestRuntime } from "$e2e/fixtures/db";

interface ClearReplyDraftsOptions {
  memberId: string;
  postIds: readonly string[];
}

export const clearReplyDrafts = ({ memberId, postIds }: ClearReplyDraftsOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.editorDraft.deleteMany({
      where: { memberId, scope: "reply", targetId: { in: [...postIds] } },
    });
  }).pipe(TestRuntime.runPromise);
