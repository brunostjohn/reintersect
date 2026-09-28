import type { Prisma } from "@reintersect/database";
import type { SlackImportFoldAnalyticsOutcome } from "@reintersect/effect/services";
import type { PromotionAuthorSource } from "#slackImport/authorResolver";
import { FOLD_TOP_LEVEL_CAP, isChannelStillLive } from "@reintersect/slack-export";
import { Array, HashSet, Match, Option, pipe } from "effect";

export type FoldSkipReason = NonNullable<Prisma.SlackImportChannelModel["foldSkipReason"]>;

export const FOLD_ANALYTICS_OUTCOMES: Readonly<
  Record<FoldSkipReason, SlackImportFoldAnalyticsOutcome>
> = {
  overCap: "over_cap",
  noMessages: "no_messages",
  stillLive: "still_live",
};

export const TOP_LEVEL_KINDS = ["message", "threadParent"] as const;

type ArchiveKind = Prisma.SlackArchiveMessageModel["kind"];

export const isTopLevelKind = (kind: ArchiveKind) => Array.contains(TOP_LEVEL_KINDS, kind);

interface FoldOutcomeOptions {
  readonly isArchived: boolean;
  readonly newestMessageAtMs: Option.Option<number>;
  readonly exportNewestMs: Option.Option<number>;
  readonly hasHumanTopLevel: boolean;
  readonly topLevelCount: number;
}

export const foldOutcome = ({
  isArchived,
  newestMessageAtMs,
  exportNewestMs,
  hasHumanTopLevel,
  topLevelCount,
}: FoldOutcomeOptions) =>
  Match.value({
    stillLive: Option.match(exportNewestMs, {
      onNone: () => false,
      onSome: (exportMs) =>
        isChannelStillLive({
          isArchived,
          newestMessageAtMs: Option.getOrNull(newestMessageAtMs),
          exportNewestMs: exportMs,
        }),
    }),
    hasHumanTopLevel,
    overCap: topLevelCount > FOLD_TOP_LEVEL_CAP,
  }).pipe(
    Match.when({ stillLive: true }, () => Option.some<FoldSkipReason>("stillLive")),
    Match.when({ hasHumanTopLevel: false }, () => Option.some<FoldSkipReason>("noMessages")),
    Match.when({ overCap: true }, () => Option.some<FoldSkipReason>("overCap")),
    Match.orElse(() => Option.none<FoldSkipReason>()),
  );

export interface FoldAuthor extends PromotionAuthorSource {
  readonly isBot: boolean;
}

export interface FoldRow {
  readonly id: string;
  readonly ts: string;
  readonly threadTs: string | null;
  readonly kind: ArchiveKind;
  readonly createdAt: Date;
  readonly author: FoldAuthor;
}

export interface FoldEntry {
  readonly row: FoldRow;
  readonly parentTs: Option.Option<string>;
}

export interface FoldPlan {
  readonly startedAt: Date;
  readonly kickoff: FoldRow;
  readonly entries: ReadonlyArray<FoldEntry>;
}

const isHumanTopLevel = (row: FoldRow) => isTopLevelKind(row.kind) && !row.author.isBot;

export const planFold = (rows: ReadonlyArray<FoldRow>) =>
  Option.map(Array.findFirst(rows, isHumanTopLevel), (kickoff): FoldPlan => {
    const others = Array.filter(rows, ({ id }) => id !== kickoff.id);
    const parents = HashSet.fromIterable(
      pipe(
        others,
        Array.filter(({ kind }) => isTopLevelKind(kind)),
        Array.map(({ ts }) => ts),
      ),
    );

    return {
      startedAt: Option.getOrElse(
        Option.map(Array.head(rows), ({ createdAt }) => createdAt),
        () => kickoff.createdAt,
      ),
      kickoff,
      entries: Array.map(others, (row) => ({
        row,
        parentTs: pipe(
          Option.fromNullable(row.threadTs),
          Option.filter((threadTs) => !isTopLevelKind(row.kind) && HashSet.has(parents, threadTs)),
        ),
      })),
    };
  });
