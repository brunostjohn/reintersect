import type { Prisma } from "@reintersect/database";
import type { ChatImportFoldAnalyticsOutcome } from "@reintersect/effect/services";
import type { PromotionAuthorSource } from "#chatImport/authorResolver";
import { FOLD_TOP_LEVEL_CAP } from "@reintersect/chat-import/fold";
import { isChannelStillLive } from "@reintersect/chat-import/proposal";
import { Array, HashMap, Match, Option, pipe } from "effect";
import { nestOneLevel } from "#chatImport/replyChains/nesting";
import { threadIdOf } from "#chatImport/threadId";

export type FoldSkipReason = NonNullable<Prisma.ChatImportChannelModel["foldSkipReason"]>;

export const FOLD_ANALYTICS_OUTCOMES: Readonly<
  Record<FoldSkipReason, ChatImportFoldAnalyticsOutcome>
> = {
  overCap: "over_cap",
  noMessages: "no_messages",
  stillLive: "still_live",
};

export const TOP_LEVEL_KINDS = ["message", "threadParent"] as const;

type ArchiveKind = Prisma.ChatArchiveMessageModel["kind"];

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
  readonly sourceMessageId: string;
  readonly sourceThreadId: string | null;
  readonly replyToSourceMessageId: string | null;
  readonly kind: ArchiveKind;
  readonly createdAt: Date;
  readonly author: FoldAuthor;
}

export interface FoldEntry {
  readonly row: FoldRow;
  readonly parentSourceMessageId: Option.Option<string>;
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
    const parents = HashMap.fromIterable(
      pipe(
        others,
        Array.filter(({ kind }) => isTopLevelKind(kind)),
        Array.map((row) => [threadIdOf(row), row.sourceMessageId] as const),
      ),
    );

    const nested = nestOneLevel(
      Array.map(others, (row) => ({
        sourceMessageId: row.sourceMessageId,
        threadParent: pipe(
          Option.fromNullable(row.sourceThreadId),
          Option.filter(() => !isTopLevelKind(row.kind)),
          Option.flatMap((sourceThreadId) => HashMap.get(parents, sourceThreadId)),
        ),
        replyTo: Option.filter(
          Option.fromNullable(row.replyToSourceMessageId),
          () => row.kind === "message",
        ),
      })),
    );

    return {
      startedAt: Option.getOrElse(
        Option.map(Array.head(rows), ({ createdAt }) => createdAt),
        () => kickoff.createdAt,
      ),
      kickoff,
      entries: Array.zipWith(others, nested, (row, parentSourceMessageId) => ({
        row,
        parentSourceMessageId,
      })),
    };
  });
