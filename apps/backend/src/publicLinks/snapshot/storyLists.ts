import type { Prisma } from "@reintersect/database/generatedClient";
import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { FrozenStoryLiveKind } from "./types";
import { filterCovered } from "@reintersect/background-jobs/stories/access";
import { PrismaService } from "@reintersect/database";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Option, pipe, Schema, String } from "effect";
import { viewTitle } from "#connect/viewSummary";
import { DbError } from "#errors/index";

const STORY_PUBLIC_LIST_LIMIT = 20;

const STORY_PUBLIC_LIST_SCAN = 60;

const CIRCLE_PLACE_SELECT = { name: true, emoji: true } satisfies Prisma.TeamSelect;

const SOURCE_ORDER = [
  { lastActivityAt: "desc" },
  { id: "desc" },
] satisfies Array<Prisma.StorySourceOrderByWithRelationInput>;

const listFailure = () => new DbError({ message: "Failed to load what a story links to" });

export interface StoryListScope {
  readonly storyId: string;
  readonly organizationId: string;
  readonly audience: Option.Option<StoryAudience>;
}

interface GatedSourceRow {
  readonly gateKind: string;
  readonly gateKey: string;
}

const unitGateOf = ({ gateKind, gateKey }: GatedSourceRow) =>
  gateKind === "story"
    ? Option.some(Option.none<StoryGate>())
    : Option.map(Schema.decodeUnknownOption(StoryGateSchema)(gateKey), Option.some);

const coveredRows = Effect.fn("publicLinks.snapshot.storyCoveredRows")(function* <
  Row extends GatedSourceRow,
>(scope: StoryListScope, rows: ReadonlyArray<Row>) {
  if (Option.isNone(scope.audience)) return Array.empty<Row>();

  const gated = Array.filterMap(rows, (row) =>
    Option.map(unitGateOf(row), (gate) => ({ row, gate })),
  );
  const covered = yield* filterCovered({
    organizationId: scope.organizationId,
    audience: scope.audience.value,
    gates: Array.dedupe(Array.map(gated, ({ gate }) => gate)),
  });

  return pipe(
    Array.filter(gated, ({ gate }) => Array.contains(covered, gate)),
    Array.map(({ row }) => row),
    Array.take(STORY_PUBLIC_LIST_LIMIT),
  );
});

const nonEmpty = (value: string | null) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

const loadConversations = Effect.fn("publicLinks.snapshot.storyConversations")(function* (
  scope: StoryListScope,
) {
  const db = yield* PrismaService;

  const sources = yield* db.storySource.findMany({
    where: {
      storyId: scope.storyId,
      state: "active",
      kind: "conversation",
      post: { mergedIntoPostId: null },
    },
    orderBy: SOURCE_ORDER,
    take: STORY_PUBLIC_LIST_SCAN,
    select: {
      gateKind: true,
      gateKey: true,
      post: {
        select: {
          id: true,
          title: true,
          aiGeneratedTitle: true,
          card: { select: { titleText: true, phase: true, whereStands: true, lineShown: true } },
          team: { select: CIRCLE_PLACE_SELECT },
        },
      },
    },
  });
  const covered = yield* coveredRows(scope, sources);

  return yield* Effect.forEach(
    Array.filterMap(covered, ({ post }) => Option.fromNullable(post)),
    (post) =>
      Effect.map(
        Option.match(nonEmpty(post.card?.titleText ?? null), {
          onNone: () => viewTitle(post),
          onSome: Effect.succeed,
        }),
        (title) => ({
          id: post.id,
          title,
          phase: post.card?.phase ?? null,
          whereStands: post.card?.lineShown === true ? post.card.whereStands : null,
          circle: post.team,
        }),
      ),
  );
});

const loadDecisions = Effect.fn("publicLinks.snapshot.storyDecisions")(function* (
  scope: StoryListScope,
) {
  const db = yield* PrismaService;

  const sources = yield* db.storySource.findMany({
    where: { storyId: scope.storyId, state: "active", kind: "decision" },
    orderBy: SOURCE_ORDER,
    take: STORY_PUBLIC_LIST_SCAN,
    select: {
      gateKind: true,
      gateKey: true,
      decision: {
        select: {
          id: true,
          titleText: true,
          summaryText: true,
          createdAt: true,
          post: { select: { team: { select: CIRCLE_PLACE_SELECT } } },
        },
      },
    },
  });
  const covered = yield* coveredRows(scope, sources);

  return Array.filterMap(covered, ({ decision }) =>
    Option.map(
      Option.fromNullable(decision),
      ({ id, titleText, summaryText, createdAt, post }) => ({
        id,
        title: titleText,
        summary: Option.getOrNull(nonEmpty(summaryText)),
        decidedAt: DateTime.unsafeMake(createdAt),
        circle: post.team,
      }),
    ),
  );
});

export interface FreezeStoryListsOptions {
  readonly scope: StoryListScope;
  readonly kinds: ReadonlyArray<FrozenStoryLiveKind>;
}

export const freezeStoryLists = Effect.fn("publicLinks.snapshot.storyLists")(function* ({
  scope,
  kinds,
}: FreezeStoryListsOptions) {
  const conversations = Effect.if(Array.contains(kinds, "conversations"), {
    onTrue: () => loadConversations(scope),
    onFalse: () => Effect.succeed([]),
  });
  const decisions = Effect.if(Array.contains(kinds, "decisions"), {
    onTrue: () => loadDecisions(scope),
    onFalse: () => Effect.succeed([]),
  });

  return yield* Effect.all({ conversations, decisions }, { concurrency: 2 });
}, Effect.mapError(listFailure));
