import type { ReplayState, ReplaySummary, ReplayWorld } from "#circleChat/replay/types";
import {
  type Gold,
  goldLabels,
  SMALLTALK,
  scoreClustering,
  smalltalkAsSingletons,
} from "@reintersect/chat-structuring";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option } from "effect";

interface MessageRow {
  readonly id: string;
  readonly postId: string | null;
  readonly filing: string;
}

const predictedLabel = ({ postId, filing }: MessageRow) =>
  Option.match(Option.fromNullable(postId), {
    onSome: (filedPostId) => Option.some(`post:${filedPostId}`),
    onNone: () => Option.some<string>(SMALLTALK).pipe(Option.filter(() => filing !== "pending")),
  });

interface SummarizeReplayOptions {
  readonly world: ReplayWorld;
  readonly state: ReplayState;
}

export const summarizeReplay = Effect.fn("chatReplay.summarize")(function* ({
  world,
  state,
}: SummarizeReplayOptions) {
  const db = yield* PrismaService;

  const live = Array.filter(
    HashMap.toEntries(state.messages),
    ([scriptMessageId]) => !HashSet.has(state.deleted, scriptMessageId),
  );
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { id: { in: Array.map(live, ([, commentId]) => commentId) } },
    select: { id: true, postId: true, filing: true },
  });
  const rowsById = new Map(Array.map(rows, (row) => [row.id, row] as const));
  const predicted = new Map(
    Array.filterMap(live, ([scriptMessageId, commentId]) =>
      Option.fromNullable(rowsById.get(commentId)).pipe(
        Option.flatMap(predictedLabel),
        Option.map((label) => [scriptMessageId, label] as const),
      ),
    ),
  );
  const present = HashSet.fromIterable(
    Array.filterMap(live, ([scriptMessageId, commentId]) =>
      Option.liftPredicate(scriptMessageId, () => rowsById.has(commentId)),
    ),
  );
  const gold = new Map<string, Gold>(
    Array.filter(Array.fromIterable(goldLabels(world.script)), ([scriptMessageId]) =>
      HashSet.has(present, scriptMessageId),
    ),
  );
  const score = scoreClustering({
    gold: smalltalkAsSingletons(gold),
    predicted: smalltalkAsSingletons(predicted),
  });
  const conversations = yield* db.teamMessageBoardPost.count({
    where: { teamId: world.teamId, mergedIntoPostId: null },
  });
  const corrections = yield* db.conversationCorrection.count({ where: { teamId: world.teamId } });
  const path = `/circles/${world.slug}`;

  return {
    path,
    url: `${appUrl}${path}`,
    messages: rows.length,
    conversations,
    corrections,
    exactMatchF1: score.exactMatch.f1,
    skipped: state.skipped,
    failed: state.failed,
  } satisfies ReplaySummary;
});

export const formatReplaySummary = (summary: ReplaySummary) =>
  [
    `Circle: ${summary.path}`,
    `Open: ${summary.url}`,
    `Messages: ${summary.messages}`,
    `Conversations: ${summary.conversations}`,
    `Corrections: ${summary.corrections}`,
    `EM-F1 against gold: ${summary.exactMatchF1.toFixed(1)}`,
    `Skipped: ${summary.skipped.length}`,
    ...Array.map(summary.skipped, (reason) => `  - ${reason}`),
    `Failed: ${summary.failed.length}`,
    ...Array.map(summary.failed, (reason) => `  - ${reason}`),
  ].join("\n");
