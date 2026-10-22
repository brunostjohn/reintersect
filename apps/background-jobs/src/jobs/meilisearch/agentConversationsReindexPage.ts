import type { UnbuildableDocument } from "./reindexPage";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, type Option } from "effect";
import { REINDEX_AGENT_CONVERSATIONS_JOB_ID } from "#jobDefinitions/meilisearch/reindexAgentConversationsInMeilisearch";
import { memoryExtrasOn } from "#memory/extrasFlag";
import {
  AGENT_CONVERSATION_DOCUMENT_SELECT,
  buildAgentConversationDocument,
} from "./agentConversationDocuments";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

export const makeAgentConversationDocumentsPageLoader = Effect.fn(
  "meilisearch.agentConversationDocumentsPageLoader",
)(function* () {
  const indexingEnabled = yield* Effect.cachedFunction((organizationId: string) =>
    memoryExtrasOn({ job: REINDEX_AGENT_CONVERSATIONS_JOB_ID, organizationId }),
  );

  return Effect.fn("meilisearch.loadAgentConversationDocumentsPage")(function* (
    cursor: Option.Option<string>,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.memberAgentConversation.findMany({
      orderBy: { id: "asc" },
      select: AGENT_CONVERSATION_DOCUMENT_SELECT,
      take: REINDEX_PAGE_SIZE,
      where: { ...getReindexWhere(cursor), deletedAt: null, parentId: null },
    });
    const results = yield* Effect.forEach(rows, (row) =>
      buildAgentConversationDocument(row).pipe(
        Effect.map((document) => Either.right(document)),
        Effect.catchTag("ConvertToTextError", ({ _tag }) =>
          Effect.succeed(Either.left<UnbuildableDocument>({ errorTag: _tag, id: row.id })),
        ),
      ),
    );
    const documents = yield* Effect.filter(Array.getRights(results), ({ orgId }) =>
      indexingEnabled(orgId),
    );

    return {
      documents,
      nextCursor: getNextReindexCursor(rows),
      skipped: Array.getLefts(results),
    };
  });
});

export const loadLiveAgentConversationDocumentIds = Effect.fn(
  "meilisearch.loadLiveAgentConversationDocumentIds",
)(function* (documentIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const conversations = yield* db.memberAgentConversation.findMany({
    select: { id: true },
    where: { deletedAt: null, id: { in: Array.fromIterable(documentIds) } },
  });

  return Array.map(conversations, ({ id }) => id);
});
