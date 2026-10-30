import type { DmPair } from "#chatImport/slack/dmPair";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { dmPairOf } from "@reintersect/zero/mutations";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { importAnalyticsSession } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { materializePairChunks, pairHasImportedMessages } from "#chatImport/slack/dmPair";
import { runImportedDmHistory } from "#dmExtras/importHistory";

const MATERIALIZABLE_STATUSES = ["active", "completed"] as const;

const PendingDmPairs = Schema.Array(
  Schema.Struct({ leftSourceUserId: Schema.String, rightSourceUserId: Schema.String }),
);

const MaterializablePairsLeft = Schema.Tuple(Schema.Struct({ pending: Schema.Boolean }));

const loadMaterializableImport = Effect.fn("chatImport.loadDmImport")(function* (importId: string) {
  const db = yield* PrismaService;

  const imported = yield* db.chatImport.findFirst({
    where: { id: importId, status: { in: [...MATERIALIZABLE_STATUSES] } },
  });

  return Option.fromNullable(imported);
});

interface LoadMatchedMembersOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly sourceUserIds: Option.Option<ReadonlyArray<string>>;
}

const loadMatchedMembers = Effect.fn("chatImport.loadDmMatchedMembers")(function* ({
  importId,
  organizationId,
  sourceUserIds,
}: LoadMatchedMembersOptions) {
  const db = yield* PrismaService;

  const people = yield* db.chatImportPerson.findMany({
    where: {
      importId,
      matchedMember: { organizationId, deactivated: false },
      ...Option.match(sourceUserIds, {
        onNone: () => ({}),
        onSome: (ids) => ({ sourceUserId: { in: Array.copy(ids) } }),
      }),
    },
    select: { sourceUserId: true, matchedMemberId: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(people, ({ sourceUserId: id, matchedMemberId }) =>
      Option.map(Option.fromNullable(matchedMemberId), (memberId) => [id, memberId] as const),
    ),
  );
});

interface FinishImportedDmsOptions {
  readonly imported: ChatImportRow;
  readonly wrote: boolean;
}

const finishImportedDms = Effect.fn("chatImport.finishImportedDms")(function* ({
  imported,
  wrote,
}: FinishImportedDmsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const [{ pending }] = yield* db
    .$queryRaw(Prisma.sql`
      SELECT EXISTS (
        SELECT 1
        FROM "ChatImportDirectMessage" AS d
        JOIN "ChatImportPerson" AS fp ON fp."importId" = d."importId"
          AND fp."sourceUserId" = d."fromSourceUserId"
        JOIN "ChatImportPerson" AS tp ON tp."importId" = d."importId"
          AND tp."sourceUserId" = d."toSourceUserId"
        JOIN "member" AS fm ON fm."id" = fp."matchedMemberId"
          AND fm."organizationId" = ${imported.organizationId} AND NOT fm."deactivated"
        JOIN "member" AS tm ON tm."id" = tp."matchedMemberId"
          AND tm."organizationId" = ${imported.organizationId} AND NOT tm."deactivated"
        WHERE d."importId" = ${imported.id} AND d."materializedAt" IS NULL AND fm."id" <> tm."id"
      ) AS "pending"
    `)
    .pipe(
      Effect.flatMap((row) =>
        Schema.decodeUnknown(MaterializablePairsLeft)(row).pipe(Effect.orDie),
      ),
    );

  if (pending) return;

  yield* scheduling.bindReferences({ importId: imported.id, source: "dm" });

  if (!wrote) return;

  const counters = yield* db.chatImport.findUnique({
    where: { id: imported.id },
    select: { dmConversationsImported: true, dmMessagesImported: true },
  });
  const session = yield* importAnalyticsSession(imported);

  yield* Option.match(Option.all({ analytics: session, totals: Option.fromNullable(counters) }), {
    onNone: () => Effect.void,
    onSome: ({ analytics, totals }) =>
      analytics.capture("import_dms_imported", {
        import_id: imported.id,
        provider: imported.provider,
        conversations: totals.dmConversationsImported,
        messages: totals.dmMessagesImported,
        $insert_id: `chat-import-dms-imported-${imported.id}`,
      }),
  });
});

export interface MaterializeDmPairOptions {
  readonly importId: string;
  readonly fromSourceUserId: string;
  readonly toSourceUserId: string;
}

export const materializeDmPair = Effect.fn("chatImport.materializeDmPair")(function* ({
  importId,
  fromSourceUserId,
  toSourceUserId,
}: MaterializeDmPairOptions) {
  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
  const imported = yield* loadMaterializableImport(importId);

  if (Option.isNone(imported)) return;

  const sourceUserIds = [fromSourceUserId, toSourceUserId] as const;
  const members = yield* loadMatchedMembers({
    importId,
    organizationId: imported.value.organizationId,
    sourceUserIds: Option.some(sourceUserIds),
  });
  const pair = pipe(
    Option.all([HashMap.get(members, fromSourceUserId), HashMap.get(members, toSourceUserId)]),
    Option.filter(([left, right]) => left !== right),
    Option.map(
      (memberIds): DmPair => ({
        importId,
        organizationId: imported.value.organizationId,
        sourceUserIds,
        memberIds,
        members,
      }),
    ),
  );

  if (Option.isNone(pair)) return;

  const written = yield* materializePairChunks(pair.value);
  const wrote = written.messages > 0;

  yield* Effect.annotateCurrentSpan({
    "slack_import.dm.conversations": written.conversations,
    "slack_import.dm.messages": written.messages,
  });
  yield* finishImportedDms({ imported: imported.value, wrote });

  const holdsHistory = wrote || (yield* pairHasImportedMessages(pair.value));

  if (!holdsHistory) return;

  yield* runImportedDmHistory({
    organizationId: imported.value.organizationId,
    ...dmPairOf(...pair.value.memberIds),
  });
});

export interface MaterializeDirectMessagesOptions {
  readonly importId: string;
  readonly sourceUserId?: string;
}

export const materializeDirectMessages = Effect.fn("chatImport.materializeDirectMessages")(
  function* ({ importId, sourceUserId }: MaterializeDirectMessagesOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
    const imported = yield* loadMaterializableImport(importId);

    if (Option.isNone(imported)) return;

    const members = yield* loadMatchedMembers({
      importId,
      organizationId: imported.value.organizationId,
      sourceUserIds: Option.none(),
    });
    const userFilter = Option.match(Option.fromNullable(sourceUserId), {
      onNone: () => Prisma.empty,
      onSome: (id) => Prisma.sql`AND ${id} IN ("fromSourceUserId", "toSourceUserId")`,
    });
    const pending = yield* db
      .$queryRaw(Prisma.sql`
        SELECT DISTINCT
          LEAST("fromSourceUserId", "toSourceUserId") AS "leftSourceUserId",
          GREATEST("fromSourceUserId", "toSourceUserId") AS "rightSourceUserId"
        FROM "ChatImportDirectMessage"
        WHERE "importId" = ${importId} AND "materializedAt" IS NULL ${userFilter}
        ORDER BY 1, 2
      `)
      .pipe(
        Effect.flatMap((rows) => Schema.decodeUnknown(PendingDmPairs)(rows).pipe(Effect.orDie)),
      );
    const pairs = Array.filter(pending, ({ leftSourceUserId, rightSourceUserId }) =>
      Option.exists(
        Option.all([
          HashMap.get(members, leftSourceUserId),
          HashMap.get(members, rightSourceUserId),
        ]),
        ([left, right]) => left !== right,
      ),
    );

    yield* Effect.forEach(
      pairs,
      ({ leftSourceUserId, rightSourceUserId }) =>
        scheduling.materializeDmPair({
          importId,
          fromSourceUserId: leftSourceUserId,
          toSourceUserId: rightSourceUserId,
        }),
      { discard: true },
    );
    yield* Effect.annotateCurrentSpan({ "slack_import.dm.pairs": pairs.length });
  },
);
