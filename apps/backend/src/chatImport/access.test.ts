import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { ChatImportDisabledError, ChatImportNotFoundError } from "@reintersect/effect/errors";
import { PosthogService } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { DISCORD_IMPORT_FLAG, loadImportForAdmin } from "./access";

const flagState = vi.hoisted(() => ({ enabled: true, discord: true }));

vi.mock("@reintersect/effect/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/effect/utils")>()),
  dev: false,
}));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/services")>();

  return {
    ...original,
    chatImportEnabled: () => Effect.succeed(flagState.enabled),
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

const createImport = (organizationId: string, provider: "slack" | "discord" = "slack") =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.create({ data: { organizationId, provider, source: "export" } }),
  );

const discordFlag = Layer.succeed(PosthogService, {
  isFeatureEnabled: (name: string) =>
    Effect.succeed(name === DISCORD_IMPORT_FLAG && flagState.discord),
} as unknown as PosthogService);

const resetFlags = Effect.sync(() => {
  flagState.enabled = true;
  flagState.discord = true;
});

describe("loadImportForAdmin", () => {
  it.effect("returns the import for an admin of the owning workspace", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID);

      const { chatImport, paid } = yield* loadImportForAdmin(created.id);

      expect(chatImport.id).toBe(created.id);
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
            message: "Only workspace admins and owners can import chat history",
          }),
        ),
      );
    }).pipe(Effect.provideService(CurrentPaid, paidAs("member")), Effect.provide(TestLayer)),
  );

  it.effect("hides imports that belong to another workspace", () =>
    Effect.gen(function* () {
      const foreign = yield* createImport(SANDBOX_ORG_ID);

      const exit = yield* Effect.exit(loadImportForAdmin(foreign.id));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportNotFoundError()));
    }).pipe(Effect.provideService(CurrentPaid, paidAs("owner")), Effect.provide(TestLayer)),
  );

  it.effect("fails closed while the feature flag is off", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID);
      flagState.enabled = false;

      const exit = yield* Effect.exit(loadImportForAdmin(created.id));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportDisabledError()));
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

  it.effect("checks the Discord flag for a Discord import, not the Slack one", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID, "discord");
      flagState.enabled = false;

      const { chatImport } = yield* loadImportForAdmin(created.id);

      expect(chatImport.provider).toBe("discord");
    }).pipe(
      Effect.ensuring(resetFlags),
      Effect.provideService(CurrentPaid, paidAs("owner")),
      Effect.provide(Layer.merge(TestLayer, discordFlag)),
    ),
  );

  it.effect("fails closed for a Discord import while the Discord flag is off", () =>
    Effect.gen(function* () {
      const created = yield* createImport(REINTERSECT_ORG_ID, "discord");
      flagState.discord = false;

      const exit = yield* Effect.exit(loadImportForAdmin(created.id));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportDisabledError()));
    }).pipe(
      Effect.ensuring(resetFlags),
      Effect.provideService(CurrentPaid, paidAs("owner")),
      Effect.provide(Layer.merge(TestLayer, discordFlag)),
    ),
  );
});
