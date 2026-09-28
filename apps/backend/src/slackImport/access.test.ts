import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { SlackImportDisabledError, SlackImportNotFoundError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "#__test__/index";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { loadImportForAdmin } from "./access";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/services")>();

  return {
    ...original,
    slackImportEnabled: () => Effect.succeed(flagState.enabled),
  };
});

const paidAs = (role: string) =>
  new Paid({
    paid: true,
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: AUSTIN_MEMBER_ID,
      role,
      userId: AUSTIN_USER_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdAt: new Date(0),
    },
    session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
    user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
  });

const TestLayer = Layer.mergeAll(
  PrismaService.Default.pipe(
    Layer.provide(
      createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
    ),
  ),
  AnalyticsTestLayer,
);

const createImport = (organizationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.slackImport.create({ data: { organizationId, source: "export" } }),
  );

describe("loadImportForAdmin", () => {
  it.effect("returns the import for an admin of the owning workspace", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID);

      const { slackImport, paid } = yield* loadImportForAdmin(created.id);

      expect(slackImport.id).toBe(created.id);
      expect(paid.member.id).toBe(AUSTIN_MEMBER_ID);
    }).pipe(Effect.provideService(CurrentPaid, paidAs("admin")), Effect.provide(TestLayer)),
  );

  it.effect("rejects members who are not admins or owners", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID);

      const exit = yield* Effect.exit(loadImportForAdmin(created.id));

      expect(exit).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only workspace admins and owners can import from Slack",
          }),
        ),
      );
    }).pipe(Effect.provideService(CurrentPaid, paidAs("member")), Effect.provide(TestLayer)),
  );

  it.effect("hides imports that belong to another workspace", () =>
    Effect.gen(function* () {
      const foreign = yield* createImport(SANDBOX_ORG_ID);

      const exit = yield* Effect.exit(loadImportForAdmin(foreign.id));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportNotFoundError()));
    }).pipe(Effect.provideService(CurrentPaid, paidAs("owner")), Effect.provide(TestLayer)),
  );

  it.effect("fails closed while the feature flag is off", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID);
      flagState.enabled = false;

      const exit = yield* Effect.exit(loadImportForAdmin(created.id));

      expect(exit).toStrictEqual(Exit.fail(new SlackImportDisabledError()));
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          flagState.enabled = true;
        }),
      ),
      Effect.provideService(CurrentPaid, paidAs("owner")),
      Effect.provide(TestLayer),
    ),
  );
});
