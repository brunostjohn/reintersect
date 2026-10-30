import type { BindReferencesPageOptions } from "#chatImport/references/types";
import { Array, Effect, Match, Option } from "effect";
import { loadReferencesPage } from "#chatImport/references/pages";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { bindChatMessageReferences } from "#circleChat/references/bind";
import { bindDirectMessageReferences } from "#dmExtras/references";
import { BindPostResources } from "#jobs/bindPostResources";
import { bindPostLinks, loadPostLinkSource } from "#memory/postLinks";

const BIND_REFERENCES_PAGE_SIZE = 200;

export const bindImportReferencesPage = Effect.fn("chatImport.references.bindPage")(function* ({
  importId,
  source,
  cursor,
  pageSize = BIND_REFERENCES_PAGE_SIZE,
}: BindReferencesPageOptions) {
  const scheduling = yield* ChatImportScheduling;

  const page = yield* loadReferencesPage({ source, importId, cursor, pageSize });
  const bound = yield* Effect.forEach(page.messageIds, (messageId) =>
    Match.value(source).pipe(
      Match.when("circle", () => bindChatMessageReferences(messageId)),
      Match.when("dm", () => bindDirectMessageReferences(messageId)),
      Match.exhaustive,
    ),
  );

  yield* Effect.forEach(
    page.postIds,
    (postId) =>
      BindPostResources.run({ postId }, Option.none()).pipe(
        Effect.zipRight(loadPostLinkSource(postId)),
        Effect.flatMap((post) => Effect.transposeMapOption(post, bindPostLinks)),
      ),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.references.source": source,
    "chat_import.references.messages": page.messageIds.length,
    "chat_import.references.conversations": page.postIds.length,
    "chat_import.references.occurrences": Array.reduce(bound, 0, (total, count) => total + count),
    "chat_import.references.continues": Option.isSome(page.next),
  });
  yield* Effect.transposeMapOption(page.next, (next) =>
    scheduling.bindReferences({ importId, source, cursor: next }),
  );

  return page.next;
});

export const skipFailedReferencesPage = Effect.fn("chatImport.references.skipFailedPage")(
  function* ({
    importId,
    source,
    cursor,
    pageSize = BIND_REFERENCES_PAGE_SIZE,
  }: BindReferencesPageOptions) {
    const scheduling = yield* ChatImportScheduling;

    const page = yield* loadReferencesPage({ source, importId, cursor, pageSize });

    yield* Effect.transposeMapOption(page.next, (next) =>
      scheduling.bindReferences({ importId, source, cursor: next }),
    );

    return page.next;
  },
);
