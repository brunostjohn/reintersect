import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { buildAppObjectDocument, LIVE_APP_OBJECT_WHERE } from "./appObjectDocuments";
import { syncAppObjectToMeilisearch } from "./syncAppObjectToMeilisearch";

const UPDATED_AT = new Date("2026-10-05T09:00:00.000Z");

const ROW = {
  id: "object-1",
  kind: "ticket",
  externalId: "T-42",
  title: "Ticket 42",
  url: "https://tracker.example.com/tickets/42",
  subtitle: "Billing",
  body: "Move invoices to the new ledger.",
  visibility: "Circles" as const,
  circleIds: ["team-1", "team-2"],
  externalUpdatedAt: UPDATED_AT,
  install: {
    id: "install-1",
    appId: "app-1",
    organizationId: "org-1",
    kind: "Workspace" as const,
    memberId: null,
  },
};

const prismaReturning = (row: unknown) => {
  const findFirst = vi.fn(() => Effect.succeed(row));

  return {
    findFirst,
    layer: Layer.succeed(PrismaService, { appSearchObject: { findFirst } } as never),
  };
};

describe("buildAppObjectDocument", () => {
  it("indexes a circle-visible object with its readership", () => {
    expect(buildAppObjectDocument(ROW)).toEqual({
      id: "object-1",
      orgId: "org-1",
      appId: "app-1",
      installId: "install-1",
      installKind: "workspace",
      devMemberId: null,
      kind: "ticket",
      externalId: "T-42",
      title: "Ticket 42",
      subtitle: "Billing",
      body: "Move invoices to the new ledger.",
      url: "https://tracker.example.com/tickets/42",
      visibility: "circles",
      circleIds: ["team-1", "team-2"],
      updatedAt: Math.floor(UPDATED_AT.getTime() / 1000),
    });
  });

  it("restricts a dev install's object to its developer and clears stray circles", () => {
    expect(
      buildAppObjectDocument({
        ...ROW,
        body: null,
        visibility: "Workspace",
        install: { ...ROW.install, kind: "DevMember", memberId: "member-dev" },
      }),
    ).toMatchObject({
      installKind: "dev",
      devMemberId: "member-dev",
      visibility: "workspace",
      circleIds: [],
      body: "",
    });
  });
});

describe("syncAppObjectToMeilisearch", () => {
  it.effect("indexes a live object", () => {
    const prisma = prismaReturning(ROW);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAppObjectToMeilisearch({ objectId: "object-1" });

      const appObjects = yield* meilisearch.getAppObjects;

      expect(appObjects.added).toEqual([buildAppObjectDocument(ROW)]);
      expect(appObjects.deleted).toEqual([]);
      expect(prisma.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "object-1", ...LIVE_APP_OBJECT_WHERE } }),
      );
    }).pipe(Effect.provide(Layer.merge(prisma.layer, MeilisearchTestLayer)));
  });

  it.effect("removes an object that is gone or whose install is no longer live", () => {
    const prisma = prismaReturning(null);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAppObjectToMeilisearch({ objectId: "object-1" });

      const appObjects = yield* meilisearch.getAppObjects;

      expect(appObjects.deleted).toEqual(["object-1"]);
      expect(appObjects.added).toEqual([]);
      expect(yield* meilisearch.getWaitedTaskUids).toHaveLength(1);
    }).pipe(Effect.provide(Layer.merge(prisma.layer, MeilisearchTestLayer)));
  });
});
