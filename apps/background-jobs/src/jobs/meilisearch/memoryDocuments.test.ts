import type { SearchMemory } from "./memoryDocuments";
import { describe, expect, it } from "@effect/vitest";
import { MEMORY_NO_EXPIRY_EPOCH_SECONDS } from "@reintersect/agent-memory/search";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { entityDocumentId } from "./entityDocuments";
import { buildMemoryDocument, loadMemoryDocuments } from "./memoryDocuments";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");
const UPDATED_AT = new Date("2026-09-12T09:30:00.000Z");
const VALID_UNTIL = new Date("2026-10-01T00:00:00.000Z");

const LAST_USED_AT = new Date("2026-09-14T07:15:00.000Z");

const MEMORY_ROW: SearchMemory = {
  createdAt: CREATED_AT,
  entities: [{ normalizedName: "bruno st john" }, { normalizedName: "zero" }],
  forgottenAt: null,
  id: "memory-1",
  kind: "work_state",
  lastUsedAt: null,
  memberId: "member-1",
  organizationId: "org-1",
  repositoryId: null,
  retiredAt: null,
  salience: "useful",
  scopeKey: "member:member-1",
  scopeKind: "member",
  supersededAt: null,
  teamId: null,
  text: "Bruno is rolling the zero replica back this week.",
  updatedAt: UPDATED_AT,
  useCount: 0,
  validUntil: null,
};

const MEMORY_DOCUMENT = {
  id: "memory-1",
  orgId: "org-1",
  scopeKey: "member:member-1",
  scopeKind: "member",
  memberId: "member-1",
  teamId: null,
  repositoryId: null,
  kind: "work_state",
  kindLabel: "work state",
  salience: "useful",
  status: "current",
  text: "Bruno is rolling the zero replica back this week.",
  entities: ["bruno st john", "zero"],
  entityIds: ["bruno st john", "zero"].map((normalizedName) =>
    entityDocumentId({ organizationId: "org-1", scopeKey: "member:member-1", normalizedName }),
  ),
  validUntil: MEMORY_NO_EXPIRY_EPOCH_SECONDS,
  createdAt: Math.floor(CREATED_AT.getTime() / 1000),
  lastUsedAt: Math.floor(CREATED_AT.getTime() / 1000),
  useCount: 0,
  updatedAt: Math.floor(UPDATED_AT.getTime() / 1000),
};

const makePrismaLayer = (memories: ReadonlyArray<unknown>) =>
  Layer.succeed(PrismaService, {
    agentMemory: { findMany: vi.fn(() => Effect.succeed(memories)) },
  } as never);

describe("buildMemoryDocument", () => {
  it("indexes a current memory with the open-ended expiry sentinel", () => {
    expect(buildMemoryDocument(MEMORY_ROW)).toEqual(MEMORY_DOCUMENT);
  });

  it("indexes an expiring memory in epoch seconds", () => {
    expect(buildMemoryDocument({ ...MEMORY_ROW, validUntil: VALID_UNTIL })).toEqual({
      ...MEMORY_DOCUMENT,
      validUntil: Math.floor(VALID_UNTIL.getTime() / 1000),
    });
  });

  it("derives the superseded status", () => {
    expect(buildMemoryDocument({ ...MEMORY_ROW, supersededAt: UPDATED_AT })).toEqual({
      ...MEMORY_DOCUMENT,
      status: "superseded",
    });
  });

  it("derives the forgotten status even when the row was also superseded", () => {
    expect(
      buildMemoryDocument({ ...MEMORY_ROW, forgottenAt: UPDATED_AT, supersededAt: UPDATED_AT }),
    ).toEqual({ ...MEMORY_DOCUMENT, status: "forgotten" });
  });

  it("falls back to the creation time while the memory has never been used", () => {
    expect(buildMemoryDocument(MEMORY_ROW).lastUsedAt).toBe(
      Math.floor(CREATED_AT.getTime() / 1000),
    );
  });

  it("indexes the recorded last use and the use count", () => {
    expect(buildMemoryDocument({ ...MEMORY_ROW, lastUsedAt: LAST_USED_AT, useCount: 4 })).toEqual({
      ...MEMORY_DOCUMENT,
      lastUsedAt: Math.floor(LAST_USED_AT.getTime() / 1000),
      useCount: 4,
    });
  });

  it("indexes the normalised entity names and the salience tier", () => {
    expect(
      buildMemoryDocument({
        ...MEMORY_ROW,
        entities: [{ normalizedName: "meilisearch" }],
        salience: "core",
      }),
    ).toEqual({
      ...MEMORY_DOCUMENT,
      entities: ["meilisearch"],
      entityIds: [
        entityDocumentId({
          organizationId: "org-1",
          scopeKey: "member:member-1",
          normalizedName: "meilisearch",
        }),
      ],
      salience: "core",
    });
  });

  it("indexes a memory that names nothing with an empty entity list", () => {
    expect(buildMemoryDocument({ ...MEMORY_ROW, entities: [] }).entities).toStrictEqual([]);
  });

  it("carries the repository scope columns", () => {
    expect(
      buildMemoryDocument({
        ...MEMORY_ROW,
        kind: "knowledge",
        memberId: null,
        repositoryId: "854321",
        scopeKey: "repository:854321",
        scopeKind: "repository",
      }),
    ).toEqual({
      ...MEMORY_DOCUMENT,
      entityIds: ["bruno st john", "zero"].map((normalizedName) =>
        entityDocumentId({
          organizationId: "org-1",
          scopeKey: "repository:854321",
          normalizedName,
        }),
      ),
      kind: "knowledge",
      kindLabel: "knowledge",
      memberId: null,
      repositoryId: "854321",
      scopeKey: "repository:854321",
      scopeKind: "repository",
    });
  });
});

describe("loadMemoryDocuments", () => {
  it.effect("builds documents for the stored memories in one query", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const result = yield* loadMemoryDocuments(["memory-1"]);

      expect(result).toEqual({ documents: [MEMORY_DOCUMENT], absentIds: [] });
      expect(db.agentMemory.findMany).toHaveBeenCalledTimes(1);
      expect(db.agentMemory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ["memory-1"] } } }),
      );
    }).pipe(Effect.provide(makePrismaLayer([MEMORY_ROW]))),
  );

  it.effect("reports a hard deleted memory as absent", () =>
    Effect.gen(function* () {
      expect(yield* loadMemoryDocuments(["memory-1", "memory-2"])).toEqual({
        documents: [MEMORY_DOCUMENT],
        absentIds: ["memory-2"],
      });
    }).pipe(Effect.provide(makePrismaLayer([MEMORY_ROW]))),
  );

  it.effect("reports a memory the consolidation pass retired as absent", () =>
    Effect.gen(function* () {
      expect(yield* loadMemoryDocuments(["memory-1"])).toEqual({
        documents: [],
        absentIds: ["memory-1"],
      });
    }).pipe(Effect.provide(makePrismaLayer([{ ...MEMORY_ROW, retiredAt: UPDATED_AT }]))),
  );
});
