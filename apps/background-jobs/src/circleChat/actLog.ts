import type { Act } from "@reintersect/chat-structuring/contract";
import type { ActedMessage } from "@reintersect/chat-structuring/status";
import type { PipelineRun, ShadowRun } from "#circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";

export type ActPath = "link" | "status";

export interface LoggedAct {
  readonly messageId: string;
  readonly acts: ReadonlyArray<Act>;
  readonly addressedTo: ReadonlyArray<string>;
  readonly confidence: number | null;
}

const ranShadow = (shadow: ShadowRun) =>
  shadow._tag === "Ran" ? Option.some(shadow.run) : Option.none<PipelineRun>();

export const linkActsOf = (primary: PipelineRun, shadow: Option.Option<ShadowRun>) =>
  Array.flatMap([primary, ...Option.toArray(Option.flatMap(shadow, ranShadow))], ({ trace }) =>
    Array.map(Array.fromIterable(trace.scored.values()), ({ acts }): LoggedAct => acts),
  );

export const statusActsOf = (acted: ReadonlyArray<ActedMessage>) =>
  Array.map(
    acted,
    ({ message, acts, addressedTo }): LoggedAct => ({
      messageId: message.id,
      acts,
      addressedTo,
      confidence: null,
    }),
  );

export interface WriteMessageActLogOptions {
  readonly teamId: string;
  readonly path: ActPath;
  readonly acts: ReadonlyArray<LoggedAct>;
}

export const writeMessageActLog = Effect.fn("circleChat.actLog.write")(function* ({
  teamId,
  path,
  acts,
}: WriteMessageActLogOptions) {
  const db = yield* PrismaService;

  const rows = Array.map(
    Array.dedupeWith(acts, (left, right) => left.messageId === right.messageId),
    (act) => ({ id: createId(), ...act }),
  );

  if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "MessageActLog" (
      "id", "teamId", "messageId", "rulesVersion", "path", "acts", "addressedTo", "confidence",
      "createdAt", "updatedAt"
    )
    SELECT
      entry."id", ${teamId}, entry."messageId", ${RULES_VERSION}, ${path},
      ARRAY(SELECT jsonb_array_elements_text(entry."acts")),
      ARRAY(SELECT jsonb_array_elements_text(entry."addressedTo")),
      entry."confidence", (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS entry(
      "id" text, "messageId" text, "acts" jsonb, "addressedTo" jsonb,
      "confidence" double precision
    )
    JOIN "TeamMessageBoardPostComment" AS message ON message."id" = entry."messageId"
    ON CONFLICT ("messageId", "rulesVersion", "path") DO UPDATE SET
      "acts" = EXCLUDED."acts",
      "addressedTo" = EXCLUDED."addressedTo",
      "confidence" = EXCLUDED."confidence",
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});
