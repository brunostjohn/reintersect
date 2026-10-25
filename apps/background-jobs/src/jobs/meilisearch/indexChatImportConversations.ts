import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { IndexChatImportConversationsDefinition } from "#jobDefinitions/meilisearch/indexChatImportConversations";
import { implementJob } from "#lib/jobs/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { buildCommentDocument, COMMENT_SEARCH_INCLUDE } from "./commentDocuments";
import {
  IMPORTED_MESSAGE_SEARCH_SELECT,
  loadImportedMessageDocuments,
} from "./importedMessageDocuments";
import { buildPostDocument, POST_SEARCH_INCLUDE } from "./postDocuments";

interface SkippedDocument {
  readonly id: string;
  readonly _tag: "ConvertToTextError" | "MarkdownConvertError";
}

const logSkipped = ({ id, _tag }: SkippedDocument) =>
  Effect.logWarning("Skipped an imported chat document", { id, errorTag: _tag }).pipe(
    Effect.as(Option.none()),
  );

export const indexChatImportConversations = Effect.fn("IndexChatImportConversationsJob.run")(
  function* ({ postIds }: { readonly postIds: ReadonlyArray<string> }) {
    const db = yield* PrismaService;
    const meilisearch = yield* MeilisearchService;

    yield* Effect.annotateCurrentSpan({ postCount: postIds.length });
    const posts = yield* db.teamMessageBoardPost.findMany({
      where: { id: { in: Array.fromIterable(postIds) } },
      include: POST_SEARCH_INCLUDE,
    });
    const comments = yield* db.teamMessageBoardPostComment.findMany({
      where: { postId: { in: Array.fromIterable(postIds) }, ...PUBLISHED_COMMENT },
      include: COMMENT_SEARCH_INCLUDE,
    });
    const promotedMessages = yield* db.chatArchiveMessage.findMany({
      where: { postId: { in: Array.fromIterable(postIds) } },
      select: IMPORTED_MESSAGE_SEARCH_SELECT,
    });
    const postDocuments = yield* Effect.forEach(posts, (post) =>
      buildPostDocument(post).pipe(
        Effect.asSome,
        Effect.catchTags({
          ConvertToTextError: ({ _tag }) => logSkipped({ id: post.id, _tag }),
          MarkdownConvertError: ({ _tag }) => logSkipped({ id: post.id, _tag }),
        }),
      ),
    ).pipe(Effect.map(Array.getSomes));
    const commentDocuments = yield* Effect.forEach(comments, (comment) =>
      buildCommentDocument(comment).pipe(
        Effect.catchTags({
          ConvertToTextError: ({ _tag }) => logSkipped({ id: comment.id, _tag }),
          MarkdownConvertError: ({ _tag }) => logSkipped({ id: comment.id, _tag }),
        }),
      ),
    ).pipe(Effect.map(Array.getSomes));

    yield* Effect.annotateCurrentSpan({
      indexedPosts: postDocuments.length,
      indexedComments: commentDocuments.length,
    });

    if (Array.isNonEmptyArray(postDocuments)) {
      const task = yield* meilisearch.posts.addDocuments(postDocuments);
      yield* meilisearch.waitForTask(task.taskUid);
    }

    if (Array.isNonEmptyArray(commentDocuments)) {
      const task = yield* meilisearch.comments.addDocuments(commentDocuments);
      yield* meilisearch.waitForTask(task.taskUid);
    }

    const archiveDocuments = yield* loadImportedMessageDocuments(promotedMessages);

    if (Array.isNonEmptyArray(archiveDocuments)) {
      const task = yield* meilisearch.importedMessages.updateDocuments(archiveDocuments);
      yield* meilisearch.waitForTask(task.taskUid);
    }
  },
);

export const IndexChatImportConversations = implementJob(IndexChatImportConversationsDefinition, {
  run: indexChatImportConversations,
  onFinalFailure: ({ postIds }: { readonly postIds: ReadonlyArray<string> }) =>
    Effect.logWarning("Imported conversation indexing exhausted its attempts", { postIds }),
});
