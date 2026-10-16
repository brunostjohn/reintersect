import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisClientService, rememberAgentPreview } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Either, Layer } from "effect";
import { loadTryTarget } from "./tryTarget";

const CONVERSATION_ID = "builder-chat";

const USER = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const MANIFEST = {
  schemaVersion: 1,
  name: "Standup",
  slug: "standup",
  hosting: "reintersect",
  scopes: [],
  commands: [{ name: "standup", description: "Post a standup", options: [] }],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

const memoryRedis = () => {
  const store = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    has: (key: string) => Effect.sync(() => store.has(key)),
    set: (key: string, value: string) =>
      Effect.sync(() => {
        store.set(key, value);

        return true as const;
      }),
  } as never);
};

const seedApp = (ownerMemberId: string, slug: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.app.create({
      data: {
        slug,
        name: "Standup",
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId,
        hosting: "Hosted",
        clientId: `rac_${slug}`,
        secret: { create: { clientSecretHash: "0".repeat(64), signingKeyEnvelope: "{}" } },
      },
      select: { id: true },
    }),
  );

const seedVersion = (appId: string, number: number, status: "Preview" | "Published") =>
  Effect.flatMap(PrismaService, (db) =>
    db.appVersion.create({
      data: {
        appId,
        number,
        status,
        manifest: MANIFEST,
        manifestHash: `hash-${number}`,
        accessDigest: "digest",
        bundleSha: `sha-${number}`,
        compatDate: "2026-10-01",
        createdVia: "Member",
        createdByMemberId: BRUNO_MEMBER_ID,
      },
      select: { id: true },
    }),
  );

const seedDevInstall = (appId: string, versionId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInstall.create({
      data: {
        appId,
        versionId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "DevMember",
        memberId: BRUNO_MEMBER_ID,
      },
      select: { id: true },
    }),
  );

const TestLayer = Layer.merge(createAllDbsLayer({ seed: true }), memoryRedis());

describe("TryAppPreview scoping", () => {
  it.effect("resolves this conversation's preview on the member's dev install", () =>
    Effect.gen(function* () {
      const app = yield* seedApp(BRUNO_MEMBER_ID, "standup-try-1");
      const preview = yield* seedVersion(app.id, 1, "Preview");
      const install = yield* seedDevInstall(app.id, preview.id);

      yield* rememberAgentPreview({ conversationId: CONVERSATION_ID, versionId: preview.id });

      const target = yield* loadTryTarget({
        user: USER,
        conversationId: CONVERSATION_ID,
        appId: app.id,
        versionId: preview.id,
      });

      expect(target).toEqual(
        Either.right({
          appId: app.id,
          appName: "Standup",
          versionId: preview.id,
          versionNumber: 1,
          installId: install.id,
          manifest: MANIFEST,
        }),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses production versions and apps the member doesn't own", () =>
    Effect.gen(function* () {
      const own = yield* seedApp(BRUNO_MEMBER_ID, "standup-try-2");
      const published = yield* seedVersion(own.id, 1, "Published");
      const foreign = yield* seedApp(FABIA_MEMBER_ID, "standup-try-3");
      const foreignPreview = yield* seedVersion(foreign.id, 1, "Preview");

      yield* rememberAgentPreview({ conversationId: CONVERSATION_ID, versionId: published.id });
      yield* rememberAgentPreview({
        conversationId: CONVERSATION_ID,
        versionId: foreignPreview.id,
      });

      const production = yield* loadTryTarget({
        user: USER,
        conversationId: CONVERSATION_ID,
        appId: own.id,
        versionId: published.id,
      });
      const notOwned = yield* loadTryTarget({
        user: USER,
        conversationId: CONVERSATION_ID,
        appId: foreign.id,
        versionId: foreignPreview.id,
      });

      expect(production).toEqual(Either.left("not-preview"));
      expect(notOwned).toEqual(Either.left("not-found"));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses previews another conversation deployed", () =>
    Effect.gen(function* () {
      const app = yield* seedApp(BRUNO_MEMBER_ID, "standup-try-4");
      const preview = yield* seedVersion(app.id, 1, "Preview");

      yield* seedDevInstall(app.id, preview.id);
      yield* rememberAgentPreview({ conversationId: "another-chat", versionId: preview.id });

      const target = yield* loadTryTarget({
        user: USER,
        conversationId: CONVERSATION_ID,
        appId: app.id,
        versionId: preview.id,
      });

      expect(target).toEqual(Either.left("not-this-conversation"));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a preview the dev install has moved past", () =>
    Effect.gen(function* () {
      const app = yield* seedApp(BRUNO_MEMBER_ID, "standup-try-5");
      const older = yield* seedVersion(app.id, 1, "Preview");
      const newer = yield* seedVersion(app.id, 2, "Preview");

      yield* seedDevInstall(app.id, newer.id);
      yield* rememberAgentPreview({ conversationId: CONVERSATION_ID, versionId: older.id });

      const target = yield* loadTryTarget({
        user: USER,
        conversationId: CONVERSATION_ID,
        appId: app.id,
        versionId: older.id,
      });

      expect(target).toEqual(Either.left("not-installed"));
    }).pipe(Effect.provide(TestLayer)),
  );
});
