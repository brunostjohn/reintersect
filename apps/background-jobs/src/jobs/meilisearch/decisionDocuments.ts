import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { DecidedDecisionExtractionFieldsSchema } from "@reintersect/decisions";
import { Array, Effect, Either, Option, Schema } from "effect";
import { decisionContextText } from "#decisions/decisionText";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

export const DECISION_SEARCH_SELECT = {
  createdAt: true,
  document: true,
  id: true,
  post: {
    select: {
      authorId: true,
      author: { select: { kind: true } },
      teamId: true,
      team: { select: { orgId: true } },
    },
  },
  postId: true,
  sourceRun: { select: { privateData: { select: { extraction: true } } } },
  summaryText: true,
  titleText: true,
} as const;

export const CURRENT_FOR_POST = { currentForPost: { isNot: null } } as const;

export type SearchDecision = Prisma.TeamMessageBoardPostDecisionGetPayload<{
  select: typeof DECISION_SEARCH_SELECT;
}>;

const extractedEntityNames = (sourceRun: SearchDecision["sourceRun"]) =>
  Schema.decodeUnknownOption(DecidedDecisionExtractionFieldsSchema)(
    sourceRun.privateData?.extraction,
  ).pipe(
    Option.map(({ entities }) => Array.map(entities, ({ name }) => name)),
    Option.getOrElse(() => []),
  );

export const buildDecisionDocument = Effect.fn("meilisearch.buildDecisionDocument")(function* (
  decision: SearchDecision,
) {
  const context = yield* decisionContextText(decision.document as JSONContent);

  return {
    id: decision.id,
    orgId: decision.post.team.orgId,
    teamId: decision.post.teamId,
    postId: decision.postId,
    ...(decision.post.author.kind === "member" ? { author: decision.post.authorId } : {}),
    circle: decision.post.teamId,
    post: decision.postId,
    title: decision.titleText,
    summary: decision.summaryText,
    context,
    entityNames: extractedEntityNames(decision.sourceRun),
    decidedAt: Math.floor(decision.createdAt.getTime() / 1000),
  };
});

export const loadPostDecisionDocument = Effect.fn("meilisearch.loadPostDecisionDocument")(
  function* (postId: string) {
    const db = yield* PrismaService;

    const decision = yield* db.teamMessageBoardPostDecision
      .findFirst({
        select: DECISION_SEARCH_SELECT,
        where: { currentForPost: { is: { id: postId } } },
      })
      .pipe(Effect.map(Option.fromNullable));

    return yield* Option.match(decision, {
      onNone: () => Effect.succeed(Option.none()),
      onSome: (value) => buildDecisionDocument(value).pipe(Effect.map(Option.some)),
    });
  },
);

export const loadDecisionDocumentsPage = Effect.fn("meilisearch.loadDecisionDocumentsPage")(
  function* (cursor: Option.Option<string>) {
    const db = yield* PrismaService;

    const decisions = yield* db.teamMessageBoardPostDecision.findMany({
      orderBy: { id: "asc" },
      select: DECISION_SEARCH_SELECT,
      take: REINDEX_PAGE_SIZE,
      where: { ...getReindexWhere(cursor), ...CURRENT_FOR_POST },
    });

    const results = yield* Effect.forEach(decisions, (decision) =>
      buildDecisionDocument(decision).pipe(
        Effect.map((document) => Either.right(document)),
        Effect.catchTag("ConvertToTextError", ({ _tag }) =>
          Effect.succeed(Either.left({ errorTag: _tag, id: decision.id })),
        ),
      ),
    );

    return {
      documents: Array.getRights(results),
      nextCursor: getNextReindexCursor(decisions),
      skipped: Array.getLefts(results),
    };
  },
);

export const loadLiveDecisionDocumentIds = Effect.fn("meilisearch.loadLiveDecisionDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const decisions = yield* db.teamMessageBoardPostDecision.findMany({
      select: { id: true },
      where: { id: { in: Array.fromIterable(documentIds) }, ...CURRENT_FOR_POST },
    });
    return Array.map(decisions, ({ id }) => id);
  },
);
