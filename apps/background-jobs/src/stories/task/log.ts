import type { StoryTaskLogRow, StoryTaskLogSettlement } from "#stories/task/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";

export const STORY_TASK_WITHHELD_PROBLEM = "withheld";

const PROBLEM_CODE = /^\w+: \d+$/;

const privateProblems = (problems: ReadonlyArray<string>) => {
  const [text, codes] = Array.partition(problems, (problem) => PROBLEM_CODE.test(problem));

  return Array.isNonEmptyReadonlyArray(text)
    ? [...codes, `${STORY_TASK_WITHHELD_PROBLEM}: ${text.length}`]
    : codes;
};

const jsonOrNull = (value: Option.Option<unknown>) =>
  Option.getOrNull(Option.map(value, (json) => JSON.stringify(json)));

export class StoryTaskLogWriter extends Effect.Service<StoryTaskLogWriter>()(
  "@reintersect/background-jobs/stories/StoryTaskLogWriter",
  {
    dependencies: [PrismaService.Default],

    effect: Effect.gen(function* () {
      const db = yield* PrismaService;

      return {
        insert: (row: StoryTaskLogRow) => {
          const id = createId();

          return db
            .$executeRaw(Prisma.sql`
              INSERT INTO "StoryTaskLog" (
                "id", "organizationId", "storyId", "task", "model", "promptVersion", "input",
                "output", "outcome", "problems", "costUsd", "latencyMs", "createdAt"
              )
              VALUES (
                ${id}, ${row.organizationId}, ${row.storyId},
                ${row.task}::"StoryTaskKind", ${row.model}, ${row.promptVersion},
                ${jsonOrNull(row.input)}::jsonb, ${jsonOrNull(row.output)}::jsonb,
                ${row.outcome}, ${JSON.stringify(row.problems)}::jsonb,
                ${row.costUsd}::double precision, ${Math.round(row.latencyMs)}::integer,
                (now() AT TIME ZONE 'UTC')
              )
            `)
            .pipe(Effect.as(id));
        },
        settle: ({ id, outcome, problems }: StoryTaskLogSettlement) =>
          db
            .$executeRaw(Prisma.sql`
              UPDATE "StoryTaskLog"
              SET
                "outcome" = ${outcome},
                "problems" = COALESCE("problems", '[]'::jsonb) || ${JSON.stringify(problems)}::jsonb
              WHERE "id" = ${id} AND "outcome" IN ('accepted', 'problems')
            `)
            .pipe(Effect.asVoid),
      };
    }),
  },
) {}

export interface RecordStoryTaskCallOptions {
  readonly row: StoryTaskLogRow;
  readonly privacy: boolean;
}

export const recordStoryTaskCall = Effect.fn("stories.task.log")(function* ({
  row,
  privacy,
}: RecordStoryTaskCallOptions) {
  const writer = yield* StoryTaskLogWriter;

  return yield* writer.insert(
    privacy
      ? {
          ...row,
          input: Option.none(),
          output: Option.none(),
          problems: privateProblems(row.problems),
        }
      : row,
  );
});

export const settleStoryTaskCall = Effect.fn("stories.task.settle")(function* (
  settlement: StoryTaskLogSettlement,
) {
  const writer = yield* StoryTaskLogWriter;

  yield* writer.settle({ ...settlement, problems: privateProblems(settlement.problems) });
});
