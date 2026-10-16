import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { AppBuilderTurn } from "./context";
import { showAppPreview } from "./handlers";
import { proposeAppPublish } from "./publishRequest";
import { AppPublishSchedulerLive } from "./publishScheduler";

const CONVERSATION_ID = "app-builder-chat";

const OWNER_TURN = {
  user: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID },
  conversationId: CONVERSATION_ID,
  agentKind: "claudeCode" as const,
  codingSandbox: true,
  mode: "attended" as const,
};

const MEMBER_TURN = {
  user: { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID },
  conversationId: CONVERSATION_ID,
  agentKind: "claudeCode" as const,
  codingSandbox: true,
  mode: "attended" as const,
};

const manifestOf = (scopes: ReadonlyArray<string>, egressHosts: ReadonlyArray<string> = []) => ({
  schemaVersion: 1,
  name: "Launchpad",
  slug: "launchpad",
  hosting: "reintersect",
  scopes,
  egressHosts,
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
});

interface SeedVersionOptions {
  readonly appId: string;
  readonly number: number;
  readonly status: "Preview" | "Published";
  readonly scopes?: ReadonlyArray<string>;
  readonly egressHosts?: ReadonlyArray<string>;
  readonly bundleSha?: string | null;
}

const seedApp = (ownerMemberId: string, slug = "launchpad-b5a869") =>
  Effect.flatMap(PrismaService, (db) =>
    db.app.create({
      data: {
        slug,
        name: "Launchpad",
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId,
        hosting: "Hosted",
        clientId: `rac_${slug}`,
        secret: { create: { clientSecretHash: "0".repeat(64), signingKeyEnvelope: "{}" } },
      },
      select: { id: true },
    }),
  );

const seedVersion = ({
  appId,
  number,
  status,
  scopes = ["blocks:write"],
  egressHosts = [],
  bundleSha = `sha-${number}`,
}: SeedVersionOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appVersion.create({
      data: {
        appId,
        number,
        status,
        manifest: manifestOf(scopes, egressHosts),
        manifestHash: `hash-${scopes.join(",")}-${egressHosts.join(",")}`,
        accessDigest: "digest",
        bundleSha,
        compatDate: "2026-10-01",
        createdVia: "Member",
        createdByMemberId: BRUNO_MEMBER_ID,
      },
      select: { id: true },
    }),
  );

const capturedProposals = Effect.flatMap(
  PosthogTest,
  ({ getCapturedEvents }) => getCapturedEvents,
).pipe(Effect.map((events) => events.filter(({ event }) => event === "app_publish_proposed")));

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AppPublishSchedulerLive.pipe(
    Layer.provideMerge(Layer.mergeAll(NotificationsTestLayer, BackgroundJobsTestLayer)),
  ),
);

describe("ProposeAppPublish", () => {
  it.effect(
    "creates one pending request per version, notifies admins once and says who reviews",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const app = yield* seedApp(FABIA_MEMBER_ID);
        const version = yield* seedVersion({ appId: app.id, number: 1, status: "Preview" });

        const first = yield* proposeAppPublish({
          ...MEMBER_TURN,
          appId: app.id,
          versionId: version.id,
        });
        const again = yield* proposeAppPublish({
          ...MEMBER_TURN,
          appId: app.id,
          versionId: version.id,
        });
        const rows = yield* db.appPublishRequest.findMany({ where: { appId: app.id } });
        const scheduled = yield* notifications.getScheduledNotifications;
        const events = yield* capturedProposals;

        expect(first).toMatchObject({
          status: "proposed",
          appId: app.id,
          versionId: version.id,
          versionNumber: 1,
          reviewer: "admins",
          firstPublish: true,
          accessChanges: ["scopes"],
          reviewUrl: expect.stringContaining("/apps/install?publish="),
        });
        expect(again).toMatchObject({
          status: "proposed",
          requestId: first.status === "proposed" ? first.requestId : "",
        });
        expect(rows).toEqual([
          expect.objectContaining({
            status: "Pending",
            versionId: version.id,
            organizationId: REINTERSECT_ORG_ID,
            requestedByMemberId: FABIA_MEMBER_ID,
            conversationId: CONVERSATION_ID,
          }),
        ]);
        expect(scheduled).toEqual([
          expect.objectContaining({
            id: "app-publish-requested",
            payload: { requestId: rows[0]?.id },
            actorId: FABIA_MEMBER_ID,
          }),
        ]);
        expect(events.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({
            app_id: app.id,
            request_id: rows[0]?.id,
            version_number: 1,
            access_widened: true,
            first_publish: true,
            requester_is_admin: false,
            $insert_id: `app-publish-proposed-${rows[0]?.id}`,
          }),
        ]);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "supersedes an older pending request, clears its notifications and lists added access",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const app = yield* seedApp(BRUNO_MEMBER_ID);

        yield* seedVersion({ appId: app.id, number: 1, status: "Published" });

        const older = yield* seedVersion({
          appId: app.id,
          number: 2,
          status: "Preview",
          egressHosts: ["api.linear.app"],
        });
        const newer = yield* seedVersion({ appId: app.id, number: 3, status: "Preview" });

        const first = yield* proposeAppPublish({
          ...OWNER_TURN,
          appId: app.id,
          versionId: older.id,
        });
        const second = yield* proposeAppPublish({
          ...OWNER_TURN,
          appId: app.id,
          versionId: newer.id,
        });
        const rows = yield* db.appPublishRequest.findMany({
          where: { appId: app.id },
          orderBy: { createdAt: "asc" },
          select: { versionId: true, status: true },
        });
        const cleanups = (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "remove-notifications",
        );
        const olderRequestId = first.status === "proposed" ? first.requestId : "";

        expect(first).toMatchObject({
          reviewer: "you",
          firstPublish: false,
          accessChanges: ["egress_hosts"],
        });
        expect(second).toMatchObject({ status: "proposed", accessChanges: [] });
        expect(rows).toEqual([
          { versionId: older.id, status: "Superseded" },
          { versionId: newer.id, status: "Pending" },
        ]);
        expect(cleanups).toEqual([
          expect.objectContaining({
            payload: { deleteKey: NotificationKeys.appPublishRequest(olderRequestId) },
            idempotencyKey: olderRequestId,
          }),
        ]);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses other members' apps, published versions, missing bundles and no-ops", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const app = yield* seedApp(BRUNO_MEMBER_ID);
      const published = yield* seedVersion({ appId: app.id, number: 1, status: "Published" });
      const unbundled = yield* seedVersion({
        appId: app.id,
        number: 2,
        status: "Preview",
        scopes: ["replies:write"],
        bundleSha: null,
      });
      const identical = yield* db.appVersion.create({
        data: {
          appId: app.id,
          number: 3,
          status: "Preview",
          manifest: manifestOf(["blocks:write"]),
          manifestHash: "hash-blocks:write-",
          accessDigest: "digest",
          bundleSha: "sha-1",
          createdVia: "Member",
        },
        select: { id: true },
      });

      const outcomes = yield* Effect.all([
        proposeAppPublish({ ...MEMBER_TURN, appId: app.id, versionId: unbundled.id }),
        proposeAppPublish({ ...OWNER_TURN, appId: app.id, versionId: published.id }),
        proposeAppPublish({ ...OWNER_TURN, appId: app.id, versionId: unbundled.id }),
        proposeAppPublish({ ...OWNER_TURN, appId: app.id, versionId: identical.id }),
      ]);

      expect(outcomes).toEqual([
        { status: "failed", reason: "not-found" },
        { status: "failed", reason: "not-preview" },
        { status: "failed", reason: "no-bundle" },
        { status: "failed", reason: "already-published" },
      ]);
      expect(yield* db.appPublishRequest.count({ where: { appId: app.id } })).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the request when analytics delivery fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const app = yield* seedApp(AUSTIN_MEMBER_ID);
      const version = yield* seedVersion({ appId: app.id, number: 1, status: "Preview" });

      yield* posthog.failCaptures;

      const outcome = yield* proposeAppPublish({
        user: { memberId: AUSTIN_MEMBER_ID, userId: "unused", orgId: REINTERSECT_ORG_ID },
        conversationId: CONVERSATION_ID,
        appId: app.id,
        versionId: version.id,
      });

      expect(outcome).toMatchObject({ status: "proposed", reviewer: "you" });
      expect(yield* db.appPublishRequest.count({ where: { appId: app.id } })).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("ShowAppPreview", () => {
  it.effect("links the playground only for the member's own preview versions", () =>
    Effect.gen(function* () {
      const app = yield* seedApp(BRUNO_MEMBER_ID);
      const preview = yield* seedVersion({ appId: app.id, number: 2, status: "Preview" });
      const published = yield* seedVersion({ appId: app.id, number: 1, status: "Published" });

      const ready = yield* showAppPreview({ appId: app.id, versionId: preview.id });
      const notPreview = yield* showAppPreview({ appId: app.id, versionId: published.id });
      const foreign = yield* showAppPreview({ appId: app.id, versionId: preview.id }).pipe(
        Effect.provideService(AppBuilderTurn, MEMBER_TURN),
      );

      expect(ready).toEqual({
        status: "ready",
        appId: app.id,
        appName: "Launchpad",
        versionId: preview.id,
        versionNumber: 2,
        playgroundUrl: expect.stringMatching(
          new RegExp(`/dev/${app.id}\\?version=${preview.id}$`, "u"),
        ),
        environmentUrl: expect.stringMatching(
          new RegExp(`/settings/developer/apps/${app.id}/environment$`, "u"),
        ),
      });
      expect(notPreview).toEqual({ status: "failed", reason: "not-preview" });
      expect(foreign).toEqual({ status: "failed", reason: "not-found" });
    }).pipe(Effect.provideService(AppBuilderTurn, OWNER_TURN), Effect.provide(TestLayer)),
  );
});
