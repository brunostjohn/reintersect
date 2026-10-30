import type { SlackMemoryUnit } from "#chatImport/memoryPlan";
import type { ChatImportProvider } from "#chatImport/types";
import type { SlackMemoryWindow } from "#memory/chatArchiveWindow";
import type { MemoryConversationOwner, MemoryModelRoute } from "#memory/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option } from "effect";
import { withImportAiPrivacy } from "#chatImport/aiPrivacy";
import { CHAT_IMPORT_MEMORY_CONCURRENCY } from "#chatImport/constants";
import { buildImportedChatMemorySource, loadChatDayMessages } from "#chatImport/memoryChat";
import { chatImportMemoryBatch, dropChatImportMemoryPlan } from "#chatImport/memoryPlanCache";
import { LIVE_IMPORT_STATUSES, moveMemoryTrack } from "#chatImport/memoryTrack";
import { importAnalyticsSession } from "#chatImport/runState";
import { buildChatArchiveMemorySource, chatWindowRef } from "#memory/chatArchiveSource";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { chatImportMemoryRoute } from "#memory/model";
import { extractPostMemoriesOnce } from "#memory/postExtraction";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MemoryScheduling } from "#memory/scheduling";

const SEED_JOB = "seed-chat-import-memory";

const UNIT_REJECTED_STATUSES = [400, 403, 413, 422];

interface SkipSlackMemoryUnitOptions {
  readonly error: { readonly _tag: string };
  readonly importId: string;
  readonly unit: SlackMemoryUnit;
}

const skipSlackMemoryUnit = ({ error, importId, unit }: SkipSlackMemoryUnitOptions) =>
  Effect.logWarning("The Slack memory seed skipped a unit", {
    errorTag: error._tag,
    importId,
    unit: unit.key,
  }).pipe(Effect.as(0));

interface ExtractImportedChatDayOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly owner: Option.Option<MemoryConversationOwner>;
  readonly route: MemoryModelRoute;
  readonly window: SlackMemoryWindow;
}

const extractImportedChatDay = Effect.fn("chatImport.extractChatDayMemory")(function* ({
  importId,
  organizationId,
  owner,
  route,
  window,
}: ExtractImportedChatDayOptions) {
  const db = yield* PrismaService;

  const messages = yield* loadChatDayMessages({ importId, window });

  if (!Array.isNonEmptyReadonlyArray(messages)) return 0;

  const extractedBefore = yield* db.agentMemoryProvenance.findFirst({
    where: {
      replyId: { in: Array.map(messages, ({ id }) => id) },
      memory: { organizationId },
    },
    select: { id: true },
  });

  if (extractedBefore !== null) return 0;

  const now = new Date(yield* Clock.currentTimeMillis);
  const built = yield* buildImportedChatMemorySource({
    currentDate: now.toISOString().slice(0, 10),
    organizationId,
    window,
    messages,
  });

  if (Array.isEmptyReadonlyArray(built.source.newMessages)) return 0;

  const extracted = yield* runMemoryExtraction({
    advanceCursor: Effect.void,
    analytics: {
      codingConversation: false,
      insertId: `memory-extracted-import-chat-${importId}-${window.teamId}-${window.sourceChannelId}-${window.day}-${window.part}`,
      sourceKind: "reply",
      toolEvidenceChars: 0,
      toolEvidenceParts: 0,
      trigger: "backfill",
      windowTruncated: built.truncated,
    },
    now,
    organizationId,
    owner,
    route,
    scopeKinds: built.scopeKinds,
    source: built.source,
  });

  return extracted.added;
});

interface ExtractSlackMemoryUnitOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly provider: ChatImportProvider;
  readonly owner: Option.Option<MemoryConversationOwner>;
  readonly route: MemoryModelRoute;
  readonly unit: SlackMemoryUnit;
}

const extractSlackMemoryUnit = ({
  importId,
  organizationId,
  provider,
  owner,
  route,
  unit,
}: ExtractSlackMemoryUnitOptions) =>
  Match.value(unit).pipe(
    Match.when({ kind: "post" }, ({ postId }) =>
      Effect.map(extractPostMemoriesOnce({ postId, route }), ({ counters }) => counters.added),
    ),
    Match.when({ kind: "window" }, ({ window }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const extractedBefore = yield* db.agentMemoryProvenance.findFirst({
          where: {
            externalRef: chatWindowRef({ provider, window }),
            memory: { organizationId },
          },
          select: { id: true },
        });

        if (extractedBefore !== null) return 0;

        const now = new Date(yield* Clock.currentTimeMillis);
        const built = yield* buildChatArchiveMemorySource({
          currentDate: now.toISOString().slice(0, 10),
          importId,
          organizationId,
          provider,
          window,
        });

        if (Array.isEmptyReadonlyArray(built.source.newMessages)) return 0;

        const extracted = yield* runMemoryExtraction({
          advanceCursor: Effect.void,
          analytics: {
            codingConversation: false,
            insertId: `memory-extracted-slack-${importId}-${window.sourceChannelId}-${window.day}-${window.part}`,
            sourceKind: "connector",
            toolEvidenceChars: 0,
            toolEvidenceParts: 0,
            trigger: "backfill",
            windowTruncated: built.truncated,
          },
          now,
          organizationId,
          owner,
          route,
          source: built.source,
        });

        return extracted.added;
      }),
    ),
    Match.when({ kind: "chat" }, ({ window }) =>
      extractImportedChatDay({ importId, organizationId, owner, route, window }),
    ),
    Match.exhaustive,
    Effect.catchTags({
      HttpResponseError: (error) =>
        error.reason === "StatusCode" &&
        Array.contains(UNIT_REJECTED_STATUSES, error.response.status)
          ? skipSlackMemoryUnit({ error, importId, unit })
          : Effect.fail(error),
      MalformedInput: (error) => skipSlackMemoryUnit({ error, importId, unit }),
      MalformedOutput: (error) => skipSlackMemoryUnit({ error, importId, unit }),
      SlackMemoryCircleRemovedError: (error) => skipSlackMemoryUnit({ error, importId, unit }),
    }),
  );

interface CompleteChatImportMemoryOptions {
  readonly capped: boolean;
  readonly importId: string;
  readonly posts: number;
  readonly startedAtMs: number;
  readonly windows: number;
}

const completeChatImportMemory = Effect.fn("chatImport.completeMemory")(function* ({
  capped,
  importId,
  posts,
  startedAtMs,
  windows,
}: CompleteChatImportMemoryOptions) {
  const db = yield* PrismaService;

  const completed = yield* moveMemoryTrack({ importId, from: ["running"], to: "completed" });

  if (!completed) return;

  yield* dropChatImportMemoryPlan(importId).pipe(
    Effect.catchTags({
      ParseError: (error) =>
        Effect.logWarning("Could not drop the cached chat import memory plan", { cause: error }),
      RedisError: (error) =>
        Effect.logWarning("Could not drop the cached chat import memory plan", { cause: error }),
    }),
  );

  const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });
  const session = yield* importAnalyticsSession(row);
  const finishedAt = yield* Clock.currentTimeMillis;

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_memory_completed", {
        import_id: importId,
        provider: row.provider,
        units: row.memoryUnitsDone,
        posts,
        windows,
        memories_added: row.memoriesImported,
        capped,
        duration_ms: finishedAt - startedAtMs,
        $insert_id: `chat-import-memory-completed-${importId}`,
      }),
  });
});

export interface SeedChatImportMemoryOptions {
  readonly importId: string;
  readonly startedAtMs?: number;
}

export const seedChatImportMemory = Effect.fn("chatImport.seedMemory")(function* ({
  importId,
  startedAtMs,
}: SeedChatImportMemoryOptions) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const found = yield* db.chatImport
    .findUnique({ where: { id: importId } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return;

  const row = found.value;
  const inFlight = row.memoryStatus === "queued" || row.memoryStatus === "running";

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.memory": inFlight,
  });

  if (!(inFlight && Array.contains(LIVE_IMPORT_STATUSES, row.status))) return;

  const importer = yield* Option.match(Option.fromNullable(row.createdByMemberId), {
    onNone: () => Effect.succeedNone,
    onSome: (id) =>
      db.member
        .findUnique({ where: { id }, select: { id: true, userId: true } })
        .pipe(Effect.map(Option.fromNullable)),
  });
  const enabled = yield* memoryEnabled({
    organizationId: row.organizationId,
    userId: Option.getOrUndefined(Option.map(importer, ({ userId }) => userId)),
  });

  if (!enabled) {
    yield* logMemoryOff({ job: SEED_JOB, organizationId: row.organizationId });
    yield* moveMemoryTrack({ importId, from: ["queued", "running"], to: "skipped" });

    return;
  }

  const started = startedAtMs ?? (yield* Clock.currentTimeMillis);
  const done = row.memoryUnitsDone;
  const plan = yield* chatImportMemoryBatch({ importId, unitsDone: done });
  const route = yield* chatImportMemoryRoute;

  yield* db.chatImport.updateMany({
    where: { id: importId, memoryStatus: "queued" },
    data: { memoryStatus: "running", memoryUnitsPlanned: plan.planned },
  });

  const owner = Option.map(
    importer,
    ({ id, userId }): MemoryConversationOwner => ({
      memberId: id,
      orgId: row.organizationId,
      userId,
    }),
  );
  const added = yield* Effect.forEach(
    plan.units,
    (unit) =>
      extractSlackMemoryUnit({
        importId,
        organizationId: row.organizationId,
        provider: row.provider,
        owner,
        route,
        unit,
      }).pipe(withImportAiPrivacy(row.provider)),
    { concurrency: CHAT_IMPORT_MEMORY_CONCURRENCY },
  );
  const next = done + plan.units.length;
  const advanced = yield* db.chatImport.updateMany({
    where: { id: importId, memoryStatus: "running", memoryUnitsDone: done },
    data: {
      memoryUnitsDone: next,
      memoriesImported: { increment: Array.reduce(added, 0, (total, count) => total + count) },
    },
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.memory_units_done": next,
    "slack_import.memory_units_planned": plan.planned,
  });

  if (advanced.count === 0) return;

  if (next < plan.planned) {
    return yield* memoryScheduling.scheduleChatImportMemory({
      importId,
      startedAtMs: started,
      unitsDone: next,
    });
  }

  yield* completeChatImportMemory({
    capped: plan.capped,
    importId,
    posts: plan.posts,
    startedAtMs: started,
    windows: plan.windows,
  });
});
