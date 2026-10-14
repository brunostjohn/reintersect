import type { AssignAliases, AssignModelOutput } from "#circleChat/prompts/assign";
import type { PromiseActAnswer } from "#circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { PromiseActSchema, STRUCTURING_ASSIGN_PROMPT_VERSION } from "#circleChat/prompts/assign";

const PROMISE_ACT_PATH = "promise";

export const PROMISE_ACT_MIN_CONFIDENCE = 0.5;

export const promiseActsOf = (output: AssignModelOutput, aliases: AssignAliases) =>
  pipe(
    output.assignments,
    Array.filterMap(
      ({ message, promise, promiseConfidence }): Option.Option<PromiseActAnswer> =>
        Option.all({
          messageId: Option.filter(Option.fromNullable(aliases.messages.get(message.trim())), () =>
            Array.contains(aliases.targets, message.trim()),
          ),
          act: Option.fromNullable(promise),
          confidence: Option.fromNullable(promiseConfidence),
        }),
    ),
    Array.dedupeWith((left, right) => left.messageId === right.messageId),
  );

export const mayPromise = ({ act }: Pick<PromiseActAnswer, "act">) => act !== "none";

export interface WritePromiseActLogOptions {
  readonly teamId: string;
  readonly answers: ReadonlyArray<PromiseActAnswer>;
}

export const writePromiseActLog = Effect.fn("circleChat.promiseActs.write")(function* ({
  teamId,
  answers,
}: WritePromiseActLogOptions) {
  const db = yield* PrismaService;

  const rows = Array.map(
    Array.dedupeWith(answers, (left, right) => left.messageId === right.messageId),
    ({ messageId, act, confidence }) => ({ id: createId(), messageId, act, confidence }),
  );

  if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "MessageActLog" (
      "id", "teamId", "messageId", "rulesVersion", "path", "acts", "addressedTo", "confidence",
      "createdAt", "updatedAt"
    )
    SELECT
      entry."id", ${teamId}, entry."messageId", ${STRUCTURING_ASSIGN_PROMPT_VERSION},
      ${PROMISE_ACT_PATH}, ARRAY[entry."act"], ARRAY[]::text[], entry."confidence",
      (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS entry(
      "id" text, "messageId" text, "act" text, "confidence" double precision
    )
    JOIN "TeamMessageBoardPostComment" AS message ON message."id" = entry."messageId"
    ON CONFLICT ("messageId", "rulesVersion", "path") DO UPDATE SET
      "acts" = EXCLUDED."acts",
      "confidence" = EXCLUDED."confidence",
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});

export const loadPromiseActs = Effect.fn("circleChat.promiseActs.load")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return Array.empty<PromiseActAnswer>();

  const rows = yield* db.messageActLog.findMany({
    where: { messageId: { in: Array.dedupe(messageIds) }, path: PROMISE_ACT_PATH },
    orderBy: { updatedAt: "desc" },
    select: { messageId: true, acts: true, confidence: true },
  });

  return Array.filterMap(
    Array.dedupeWith(rows, (left, right) => left.messageId === right.messageId),
    ({ messageId, acts, confidence }) =>
      Option.map(
        Option.flatMap(Array.head(acts), Schema.decodeUnknownOption(PromiseActSchema)),
        (act): PromiseActAnswer => ({ messageId, act, confidence: confidence ?? 0 }),
      ),
  );
});
