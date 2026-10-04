import type { DayFile } from "@reintersect/slack-export";
import type { DayFileImportContext } from "#chatImport/slack/dayFileImport";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashSet, Order, pipe } from "effect";
import { SLACK_THREAD_PARENT_LOOKBACK_DAYS } from "#chatImport/constants";
import { importDayFile } from "#chatImport/slack/dayFileImport";

const DAY_MS = Duration.toMillis(Duration.days(1));

const dayStartMs = (dayFile: DayFile) => Date.parse(`${dayFile.date}T00:00:00.000Z`);

interface ImportMissingThreadParentsOptions {
  readonly dayFiles: ReadonlyArray<DayFile>;
  readonly sourceThreadId: HashSet.HashSet<string>;
}

export const importMissingThreadParents = Effect.fn("chatImport.importMissingThreadParents")(
  function* (
    context: DayFileImportContext,
    { dayFiles, sourceThreadId }: ImportMissingThreadParentsOptions,
  ) {
    const db = yield* PrismaService;

    const { importId, channel } = context.target;
    const existing = yield* db.chatArchiveMessage.findMany({
      where: {
        importId,
        sourceChannelId: channel.sourceChannelId,
        sourceMessageId: { in: Array.fromIterable(sourceThreadId) },
      },
      select: { sourceMessageId: true },
    });
    const missing = HashSet.difference(
      sourceThreadId,
      HashSet.fromIterable(Array.map(existing, ({ sourceMessageId }) => sourceMessageId)),
    );
    const earliestMs = context.window.startMs - (SLACK_THREAD_PARENT_LOOKBACK_DAYS + 1) * DAY_MS;
    const candidates = pipe(
      dayFiles,
      Array.filter((dayFile) => {
        const startMs = dayStartMs(dayFile);

        return startMs < context.window.startMs + DAY_MS && startMs >= earliestMs;
      }),
      Array.sort(Order.reverse(Order.mapInput(Order.string, (dayFile: DayFile) => dayFile.date))),
    );

    yield* Effect.annotateCurrentSpan({
      "slack_import.thread_parents.missing": HashSet.size(missing),
      "slack_import.thread_parents.day_files": candidates.length,
    });

    const unresolved = yield* Effect.reduce(candidates, missing, (remaining, dayFile) =>
      HashSet.size(remaining) === 0
        ? Effect.succeed(remaining)
        : importDayFile(context, {
            dayFile,
            includeOutsideWindow: new Set(remaining),
          }).pipe(
            Effect.map((drafts) =>
              HashSet.difference(
                remaining,
                HashSet.fromIterable(Array.map(drafts, (draft) => draft.sourceMessageId)),
              ),
            ),
          ),
    );

    yield* Effect.annotateCurrentSpan({
      "slack_import.thread_parents.unresolved": HashSet.size(unresolved),
    });

    return HashSet.size(missing) - HashSet.size(unresolved);
  },
);
