import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import type { ViewVisibility } from "./viewVisibility";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Array, DateTime, Effect, HashMap, Match, Option, Predicate } from "effect";
import { DbError } from "#errors/index";
import { loadViewDocumentScope } from "./viewDocument";
import { toViewAuthor } from "./viewSummary";
import { decisionVisible, visibleDecisionWhere, visiblePostsWhere } from "./viewVisibility";

type ViewDecisionResource = ConnectViewResources["decisions"][string];

const VIEW_DECISION_SELECT = {
  id: true,
  postId: true,
  titleText: true,
  document: true,
  createdAt: true,
  post: {
    select: {
      currentDecisionId: true,
      currentDecision: { select: { crossable: true, createdAt: true } },
    },
  },
  participants: {
    where: { role: "action_owner" },
    orderBy: { rank: "asc" },
    select: { member: { select: { actor: { select: ACTOR_IDENTITY_SELECT } } } },
  },
} satisfies Prisma.TeamMessageBoardPostDecisionSelect;

type ViewDecisionRow = Prisma.TeamMessageBoardPostDecisionGetPayload<{
  select: typeof VIEW_DECISION_SELECT;
}>;

const decisionsFailure = () => new DbError({ message: "Failed to load the shared decisions" });

interface DecisionStatusOptions {
  readonly row: ViewDecisionRow;
  readonly latestAt: Option.Option<Date>;
  readonly visibility: ViewVisibility;
}

const decisionStatus = ({ row, latestAt, visibility }: DecisionStatusOptions) => {
  const visibleCurrent = Option.exists(Option.fromNullable(row.post.currentDecision), (decision) =>
    decisionVisible({ visibility, decision }),
  );
  const visibleNewer = Option.exists(latestAt, (at) => at.getTime() > row.createdAt.getTime());

  return Match.value(row.post.currentDecisionId).pipe(
    Match.when(
      (current) => current === row.id,
      () => "current" as const,
    ),
    Match.when(
      () => visibleCurrent || visibleNewer,
      () => "superseded" as const,
    ),
    Match.when(Predicate.isNotNull, () => "current" as const),
    Match.orElse(() => "removed" as const),
  );
};

export interface LoadViewDecisionsOptions {
  readonly context: ViewContext;
  readonly decisionIds: ReadonlyArray<string>;
}

export const loadViewDecisions = Effect.fn("connect.view.decisions")(function* ({
  context,
  decisionIds,
}: LoadViewDecisionsOptions) {
  const db = yield* PrismaService;

  const { visibility } = context;

  if (!Array.isNonEmptyReadonlyArray(decisionIds)) return [];

  const rows = yield* db.teamMessageBoardPostDecision
    .findMany({
      where: {
        id: { in: Array.dedupe(decisionIds) },
        post: visiblePostsWhere(visibility),
        ...visibleDecisionWhere(visibility),
      },
      select: VIEW_DECISION_SELECT,
    })
    .pipe(Effect.mapError(decisionsFailure));
  const latest = yield* db.teamMessageBoardPostDecision
    .groupBy({
      by: ["postId"],
      where: {
        postId: { in: Array.dedupe(Array.map(rows, ({ postId }) => postId)) },
        ...visibleDecisionWhere(visibility),
      },
      _max: { createdAt: true },
    })
    .pipe(Effect.mapError(decisionsFailure));

  const scope = yield* loadViewDocumentScope({
    context,
    documents: Array.map(rows, ({ document }) => document),
  });
  const latestByPost = HashMap.fromIterable(
    Array.map(latest, ({ postId, _max }) => [postId, Option.fromNullable(_max.createdAt)] as const),
  );

  return Array.map(rows, (row) => ({
    id: row.id,
    resource: {
      document: sanitizeViewerDocument(scope, row.document),
      title: row.titleText,
      status: decisionStatus({
        row,
        latestAt: Option.flatten(HashMap.get(latestByPost, row.postId)),
        visibility,
      }),
      decidedAt: DateTime.unsafeMake(row.createdAt),
      owners: Array.filterMap(row.participants, ({ member }) =>
        Option.map(Option.fromNullable(member.actor), (author) =>
          toViewAuthor({ author, context }),
        ),
      ),
    } satisfies ViewDecisionResource,
  }));
});
