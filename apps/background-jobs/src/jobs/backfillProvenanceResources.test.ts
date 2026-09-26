import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { BackfillProvenanceResources } from "#jobs/backfillProvenanceResources";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const ISSUE_REF = "linear:issue:REI-412";

const ISSUE_URL = "https://linear.app/reintersect/issue/REI-412";

const scheduled: Array<string> = [];

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(ConnectorScheduling, {
    scheduleConnectorMemory: () => Effect.void,
    scheduleConnectorImport: () => Effect.void,
    scheduleConnectorMemoryRetraction: () => Effect.void,
    scheduleMemoryConsolidation: () => Effect.void,
    scheduleConnectorResourceResolve: ({ organizationId }) =>
      Effect.sync(() => {
        scheduled.push(organizationId);
      }),
    scheduleConnectorResourceSync: () => Effect.void,
    scheduleConnectorWriteBack: () => Effect.void,
    scheduleResourceWriteBack: () => Effect.void,
    scheduleReferenceContext: () => Effect.void,
    scheduleReferenceContextRefresh: () => Effect.void,
  }),
);

const seedConnectorMemory = Effect.fn("test.seedConnectorMemory")(function* (text: string) {
  const db = yield* PrismaService;

  const memory = yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text,
      contentHash: text,
    },
    select: { id: true },
  });

  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: memory.id,
      sourceKind: "connector",
      sourceKey: ISSUE_REF,
      externalRef: ISSUE_REF,
      externalUrl: ISSUE_URL,
      observedAt: new Date(),
    },
  });
});

const seedRefMemories = Effect.fn("test.seedRefMemories")(function* (count: number) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    Array.range(1, count),
    (index) =>
      db.agentMemory
        .create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "workspace",
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            kind: "knowledge",
            text: `The digest window moved, note ${index}.`,
            contentHash: `page-${index}`,
          },
          select: { id: true },
        })
        .pipe(
          Effect.flatMap((memory) =>
            db.agentMemoryProvenance.create({
              data: {
                memoryId: memory.id,
                sourceKind: "connector",
                sourceKey: `linear:issue:REI-${index}`,
                externalRef: `linear:issue:REI-${index}`,
                externalUrl: `https://linear.app/reintersect/issue/REI-${index}`,
                observedAt: new Date(),
              },
            }),
          ),
        ),
    { concurrency: 8, discard: true },
  );
});

describe("BackfillProvenanceResources", () => {
  it.effect(
    "links every unlinked connector row to one record and queues the resolver once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        yield* seedConnectorMemory("The digest window moved to Friday.");
        yield* seedConnectorMemory("The digest window needs a product review.");

        yield* BackfillProvenanceResources.run(
          { organizationId: REINTERSECT_ORG_ID },
          Option.none(),
        );

        const records = yield* db.connectorResource.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, externalRef: ISSUE_REF },
          select: { id: true, provider: true, url: true, title: true, syncedAt: true },
        });

        expect(records).toHaveLength(1);
        expect(records[0]?.provider).toBe("Linear");
        expect(records[0]?.url).toBe(ISSUE_URL);
        expect(records[0]?.syncedAt).toBeNull();

        expect(
          yield* db.agentMemoryProvenance.count({
            where: { sourceKind: "connector", connectorResourceId: records[0]?.id },
          }),
        ).toBe(2);
        expect(scheduled).toEqual([REINTERSECT_ORG_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps an existing record and leaves already linked rows untouched",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        const record = yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalRef: ISSUE_REF,
            url: ISSUE_URL,
            title: "Digest window follow up",
            description: "",
            details: {},
            syncedAt: new Date(),
          },
          select: { id: true },
        });

        yield* seedConnectorMemory("The digest window moved to Friday.");

        yield* BackfillProvenanceResources.run(
          { organizationId: REINTERSECT_ORG_ID },
          Option.none(),
        );
        yield* BackfillProvenanceResources.run(
          { organizationId: REINTERSECT_ORG_ID },
          Option.none(),
        );

        expect(
          yield* db.connectorResource.count({
            where: { organizationId: REINTERSECT_ORG_ID, externalRef: ISSUE_REF },
          }),
        ).toBe(1);
        expect(
          yield* db.connectorResource.findUniqueOrThrow({
            where: { id: record.id },
            select: { title: true },
          }),
        ).toEqual({ title: "Digest window follow up" });
        expect(
          yield* db.agentMemoryProvenance.count({
            where: { sourceKind: "connector", connectorResourceId: record.id },
          }),
        ).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
  it.effect(
    "walks past the first page of provenance rows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        yield* seedRefMemories(520);

        yield* BackfillProvenanceResources.run(
          { organizationId: REINTERSECT_ORG_ID },
          Option.none(),
        );

        expect(
          yield* db.connectorResource.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(520);
        expect(
          yield* db.agentMemoryProvenance.count({
            where: { sourceKind: "connector", connectorResourceId: null },
          }),
        ).toBe(0);
        expect(scheduled).toStrictEqual([REINTERSECT_ORG_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 180_000 },
  );
});
