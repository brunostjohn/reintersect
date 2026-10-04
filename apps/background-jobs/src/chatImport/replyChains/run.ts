import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Schema } from "effect";
import { withImportAiPrivacy } from "#chatImport/aiPrivacy";
import { reconcileImportTotals } from "#chatImport/archiveTotals";
import { scheduleImportFollowUps } from "#chatImport/messageFollowUps";
import {
  classifyImportReplyChains,
  EMPTY_REPLY_CHAIN_OUTCOME,
} from "#chatImport/replyChains/classify";
import { importAnalyticsSession, loadActiveImport } from "#chatImport/runState";

const DecidedChains = Schema.Array(
  Schema.Struct({ decided: Schema.Number, accepted: Schema.Number, attached: Schema.Number }),
);

const decidedChains = Effect.fn("chatImport.replyChains.decidedChains")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT count(*)::int AS decided,
      (count(*) FILTER (WHERE "chainThreadId" IS NOT NULL))::int AS accepted,
      (count(*) FILTER (
        WHERE "chainThreadId" IS NOT NULL AND "chainThreadId" <> "sourceMessageId"
      ))::int AS attached
    FROM "ChatArchiveMessage"
    WHERE "importId" = ${importId} AND "replyChainCheckedAt" IS NOT NULL
  `);
  const decoded = yield* Schema.decodeUnknown(DecidedChains)(rows).pipe(Effect.orDie);

  return Option.getOrElse(Array.head(decoded), () => ({ decided: 0, accepted: 0, attached: 0 }));
});

interface CaptureClassifiedOptions {
  readonly chatImport: ChatImportRow;
  readonly failed: number;
}

const captureClassified = Effect.fn("chatImport.replyChains.captureClassified")(function* ({
  chatImport,
  failed,
}: CaptureClassifiedOptions) {
  const totals = yield* decidedChains(chatImport.id);
  const session = yield* importAnalyticsSession(chatImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_reply_chains_classified", {
        import_id: chatImport.id,
        provider: chatImport.provider,
        candidates: totals.decided + failed,
        accepted: totals.accepted,
        attached_to_threads: totals.attached,
        failed,
        $insert_id: `chat-import-reply-chains-classified-${chatImport.id}`,
      }),
  });
});

const loadPendingImport = (importId: string) =>
  Effect.map(
    loadActiveImport(importId),
    Option.filter(({ followUpsScheduledAt }) => followUpsScheduledAt === null),
  );

export const skipReplyChainClassification = Effect.fn("chatImport.replyChains.skip")(function* (
  importId: string,
) {
  const pending = yield* loadPendingImport(importId);

  yield* Effect.when(scheduleImportFollowUps({ importId }), () => Option.isSome(pending));
});

export const runReplyChainClassification = Effect.fn("chatImport.replyChains.run")(function* (
  importId: string,
) {
  const pending = yield* loadPendingImport(importId);

  if (Option.isNone(pending)) return;

  const chatImport = pending.value;
  const isDiscord = chatImport.provider === "discord";
  const outcome = yield* Effect.if(isDiscord, {
    onTrue: () =>
      classifyImportReplyChains(importId).pipe(withImportAiPrivacy(chatImport.provider)),
    onFalse: () => Effect.succeed(EMPTY_REPLY_CHAIN_OUTCOME),
  });

  yield* reconcileImportTotals(importId);
  yield* scheduleImportFollowUps({ importId });
  yield* Effect.when(captureClassified({ chatImport, failed: outcome.failed }), () => isDiscord);
});
