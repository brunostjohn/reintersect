import type { DmPair } from "#slackImport/dmPair";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { materializePairChunks } from "#slackImport/dmPair";
import { importAnalyticsSession } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

const MATERIALIZABLE_STATUSES = ["active", "completed"] as const;

const PendingDmPairs = Schema.Array(
  Schema.Struct({ leftSlackUserId: Schema.String, rightSlackUserId: Schema.String }),
);

const MaterializablePairsLeft = Schema.Tuple(Schema.Struct({ pending: Schema.Boolean }));

const loadMaterializableImport = Effect.fn("slackImport.loadDmImport")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const imported = yield* db.slackImport.findFirst({
    where: { id: importId, status: { in: [...MATERIALIZABLE_STATUSES] } },
  });

  return Option.fromNullable(imported);
});

interface LoadMatchedMembersOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly slackUserIds: Option.Option<ReadonlyArray<string>>;
}

const loadMatchedMembers = Effect.fn("slackImport.loadDmMatchedMembers")(function* ({
  importId,
  organizationId,
  slackUserIds,
}: LoadMatchedMembersOptions) {
  const db = yield* PrismaService;

  const people = yield* db.slackImportPerson.findMany({
    where: {
      importId,
      matchedMember: { organizationId, deactivated: false },
      ...Option.match(slackUserIds, {
        onNone: () => ({}),
        onSome: (ids) => ({ slackUserId: { in: Array.copy(ids) } }),
      }),
    },
    select: { slackUserId: true, matchedMemberId: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(people, ({ slackUserId: id, matchedMemberId }) =>
      Option.map(Option.fromNullable(matchedMemberId), (memberId) => [id, memberId] as const),
    ),
  );
});

const captureDmsImported = Effect.fn("slackImport.captureDmsImported")(function* (
  imported: SlackImportRow,
) {
  const db = yield* PrismaService;

  const [{ pending }] = yield* db
    .$queryRaw(Prisma.sql`
      SELECT EXISTS (
        SELECT 1
        FROM "SlackImportDirectMessage" AS d
        JOIN "SlackImportPerson" AS fp ON fp."importId" = d."importId"
          AND fp."slackUserId" = d."fromSlackUserId"
        JOIN "SlackImportPerson" AS tp ON tp."importId" = d."importId"
          AND tp."slackUserId" = d."toSlackUserId"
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

  const counters = yield* db.slackImport.findUnique({
    where: { id: imported.id },
    select: { dmConversationsImported: true, dmMessagesImported: true },
  });
  const session = yield* importAnalyticsSession(imported);

  yield* Option.match(Option.all({ analytics: session, totals: Option.fromNullable(counters) }), {
    onNone: () => Effect.void,
    onSome: ({ analytics, totals }) =>
      analytics.capture("slack_import_dms_imported", {
        import_id: imported.id,
        conversations: totals.dmConversationsImported,
        messages: totals.dmMessagesImported,
        $insert_id: `slack-import-dms-imported-${imported.id}`,
      }),
  });
});

export interface MaterializeDmPairOptions {
  readonly importId: string;
  readonly fromSlackUserId: string;
  readonly toSlackUserId: string;
}

export const materializeDmPair = Effect.fn("slackImport.materializeDmPair")(function* ({
  importId,
  fromSlackUserId,
  toSlackUserId,
}: MaterializeDmPairOptions) {
  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
  const imported = yield* loadMaterializableImport(importId);

  if (Option.isNone(imported)) return;

  const slackUserIds = [fromSlackUserId, toSlackUserId] as const;
  const members = yield* loadMatchedMembers({
    importId,
    organizationId: imported.value.organizationId,
    slackUserIds: Option.some(slackUserIds),
  });
  const pair = pipe(
    Option.all([HashMap.get(members, fromSlackUserId), HashMap.get(members, toSlackUserId)]),
    Option.filter(([left, right]) => left !== right),
    Option.map((memberIds): DmPair => ({ importId, slackUserIds, memberIds, members })),
  );

  if (Option.isNone(pair)) return;

  const written = yield* materializePairChunks(pair.value);

  yield* Effect.annotateCurrentSpan({
    "slack_import.dm.conversations": written.conversations,
    "slack_import.dm.messages": written.messages,
  });

  if (written.messages === 0) return;

  yield* captureDmsImported(imported.value);
});

export interface MaterializeDirectMessagesOptions {
  readonly importId: string;
  readonly slackUserId?: string;
}

export const materializeDirectMessages = Effect.fn("slackImport.materializeDirectMessages")(
  function* ({ importId, slackUserId }: MaterializeDirectMessagesOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* SlackImportScheduling;

    yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
    const imported = yield* loadMaterializableImport(importId);

    if (Option.isNone(imported)) return;

    const members = yield* loadMatchedMembers({
      importId,
      organizationId: imported.value.organizationId,
      slackUserIds: Option.none(),
    });
    const userFilter = Option.match(Option.fromNullable(slackUserId), {
      onNone: () => Prisma.empty,
      onSome: (id) => Prisma.sql`AND ${id} IN ("fromSlackUserId", "toSlackUserId")`,
    });
    const pending = yield* db
      .$queryRaw(Prisma.sql`
        SELECT DISTINCT
          LEAST("fromSlackUserId", "toSlackUserId") AS "leftSlackUserId",
          GREATEST("fromSlackUserId", "toSlackUserId") AS "rightSlackUserId"
        FROM "SlackImportDirectMessage"
        WHERE "importId" = ${importId} AND "materializedAt" IS NULL ${userFilter}
        ORDER BY 1, 2
      `)
      .pipe(
        Effect.flatMap((rows) => Schema.decodeUnknown(PendingDmPairs)(rows).pipe(Effect.orDie)),
      );
    const pairs = Array.filter(pending, ({ leftSlackUserId, rightSlackUserId }) =>
      Option.exists(
        Option.all([HashMap.get(members, leftSlackUserId), HashMap.get(members, rightSlackUserId)]),
        ([left, right]) => left !== right,
      ),
    );

    yield* Effect.forEach(
      pairs,
      ({ leftSlackUserId, rightSlackUserId }) =>
        scheduling.materializeDmPair({
          importId,
          fromSlackUserId: leftSlackUserId,
          toSlackUserId: rightSlackUserId,
        }),
      { discard: true },
    );
    yield* Effect.annotateCurrentSpan({ "slack_import.dm.pairs": pairs.length });
  },
);
