import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import { announceAppVersion, commitAppVersion, publishAppVersion } from "./publish";
import {
  ADMIN,
  OWNER,
  RegistryTestLayer,
  seedRegistryApp,
  seedRegistryInstall,
  testManifest,
} from "./testFixtures";

const author = { kind: "member" as const, memberId: OWNER.memberId, userId: OWNER.userId };

const teammate = { kind: "member" as const, memberId: ADMIN.memberId, userId: ADMIN.userId };

const pullRequest = {
  kind: "githubOidc" as const,
  repository: "acme/deploys",
  ref: "refs/pull/12/merge",
  sha: "4f2c9e1a7b3d5f60c8e2a1b9d7f3e5c2a4b6d8e0",
};

const installState = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInstall.findUniqueOrThrow({
      where: { id },
      select: { versionId: true, status: true, scopes: true },
    }),
  );

const versionOfInstall = (id: string) => Effect.map(installState(id), ({ versionId }) => versionId);

const seedPreviewInstalls = Effect.gen(function* () {
  const app = yield* seedRegistryApp();
  const published = yield* publishAppVersion({
    app,
    manifest: testManifest(),
    target: "production",
    author,
  });
  const install = (kind: "Workspace" | "DevMember", memberId: string) =>
    seedRegistryInstall({
      appId: app.id,
      versionId: published.version.id,
      kind,
      scopes: ["replies:write"],
      memberId,
    });

  return {
    app,
    publishedId: published.version.id,
    ownerDev: yield* install("DevMember", OWNER.memberId),
    teammateDev: yield* install("DevMember", ADMIN.memberId),
    workspace: yield* install("Workspace", OWNER.memberId),
  };
});

describe("publishAppVersion", () => {
  it.effect("publishes the first production version and reuses it for an unchanged manifest", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedRegistryApp();
      const manifest = testManifest({ name: "Acme Deploys v1" });

      const first = yield* publishAppVersion({ app, manifest, target: "production", author });
      const repeat = yield* publishAppVersion({ app, manifest, target: "production", author });
      const stored = yield* db.app.findUniqueOrThrow({ where: { id: app.id } });

      expect(first.created).toBe(true);
      expect(first.version).toMatchObject({ number: 1, status: "Published" });
      expect(repeat.created).toBe(false);
      expect(repeat.version.id).toBe(first.version.id);
      expect(stored).toMatchObject({
        name: "Acme Deploys v1",
        endpointUrl: "https://acme.example.com/reintersect",
      });
      expect(yield* db.appVersion.count({ where: { appId: app.id } })).toBe(1);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("holds workspace installs for reconsent when access widens and frees them later", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const app = yield* seedRegistryApp();
      const original = yield* publishAppVersion({
        app,
        manifest: testManifest(),
        target: "production",
        author,
      });
      const workspace = yield* seedRegistryInstall({
        appId: app.id,
        versionId: original.version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const dev = yield* seedRegistryInstall({
        appId: app.id,
        versionId: original.version.id,
        kind: "DevMember",
        scopes: ["replies:write"],
      });

      const widened = yield* publishAppVersion({
        app,
        manifest: testManifest({ scopes: ["replies:write", "notifications:write"] }),
        target: "production",
        author,
      });
      const afterWidening = yield* installState(workspace.id);
      const devAfterWidening = yield* installState(dev.id);
      const narrowed = yield* publishAppVersion({
        app,
        manifest: testManifest({ scopes: [] }),
        target: "production",
        author,
      });
      const afterNarrowing = yield* installState(workspace.id);
      const events = yield* posthog.getCapturedEvents;

      expect(widened.reconsentRequired).toBe(true);
      expect(widened.accessWidened).toStrictEqual(["scope:notifications:write"]);
      expect(afterWidening).toStrictEqual({
        versionId: original.version.id,
        status: "AwaitingReconsent",
        scopes: ["replies:write"],
      });
      expect(devAfterWidening).toMatchObject({
        versionId: widened.version.id,
        status: "Active",
        scopes: ["replies:write", "notifications:write"],
      });
      expect(narrowed.reconsentRequired).toBe(false);
      expect(afterNarrowing).toStrictEqual({
        versionId: narrowed.version.id,
        status: "Active",
        scopes: [],
      });
      expect(events).toContainEqual(
        expect.objectContaining({
          event: "app_reconsent_required",
          properties: expect.objectContaining({
            app_id: app.id,
            version_number: 2,
            installs_awaiting_reconsent: 1,
            widened: ["scopes"],
          }),
        }),
      );
      expect(events).toContainEqual(
        expect.objectContaining({
          event: "app_version_published",
          properties: expect.objectContaining({
            version_number: 3,
            access_widened: false,
            icon_set_in_code: false,
            installs_updated: 2,
          }),
        }),
      );
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("moves only dev installs on preview syncs and captures only the preview", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const app = yield* seedRegistryApp();
      const published = yield* publishAppVersion({
        app,
        manifest: testManifest(),
        target: "production",
        author,
      });
      const workspace = yield* seedRegistryInstall({
        appId: app.id,
        versionId: published.version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const dev = yield* seedRegistryInstall({
        appId: app.id,
        versionId: published.version.id,
        kind: "DevMember",
        scopes: ["replies:write"],
      });
      const capturedBefore = (yield* posthog.getCapturedEvents).length;

      const preview = yield* publishAppVersion({
        app,
        manifest: testManifest({ scopes: ["replies:write", "blocks:write"] }),
        target: "preview",
        author,
      });

      expect(preview.version.status).toBe("Preview");
      expect(preview.reconsentRequired).toBe(false);
      expect((yield* installState(workspace.id)).versionId).toBe(published.version.id);
      expect((yield* installState(dev.id)).versionId).toBe(preview.version.id);
      expect((yield* posthog.getCapturedEvents).slice(capturedBefore)).toEqual([
        expect.objectContaining({
          event: "app_preview_published",
          properties: expect.objectContaining({
            app_id: app.id,
            version_id: preview.version.id,
            hosting: "self",
            created_via: "cli",
          }),
        }),
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("moves only the deploying member's own dev install onto their preview", () =>
    Effect.gen(function* () {
      const { app, publishedId, ownerDev, teammateDev, workspace } = yield* seedPreviewInstalls;

      const preview = yield* publishAppVersion({
        app,
        manifest: testManifest({ scopes: ["replies:write", "blocks:write"] }),
        target: "preview",
        author: teammate,
      });

      expect(preview.rollout).toStrictEqual({ updated: 1, awaitingReconsent: 0 });
      expect(yield* installState(teammateDev.id)).toStrictEqual({
        versionId: preview.version.id,
        status: "Active",
        scopes: ["replies:write", "blocks:write"],
      });
      expect(yield* versionOfInstall(ownerDev.id)).toBe(publishedId);
      expect(yield* versionOfInstall(workspace.id)).toBe(publishedId);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("moves no install onto a pull request preview from a deploy token", () =>
    Effect.gen(function* () {
      const { app, publishedId, ownerDev, teammateDev, workspace } = yield* seedPreviewInstalls;

      const preview = yield* publishAppVersion({
        app,
        manifest: testManifest({ scopes: ["replies:write", "blocks:write"] }),
        target: "preview",
        author: pullRequest,
      });

      expect(preview).toMatchObject({
        created: true,
        version: { status: "Preview" },
        rollout: { updated: 0, awaitingReconsent: 0 },
      });
      expect(yield* versionOfInstall(ownerDev.id)).toBe(publishedId);
      expect(yield* versionOfInstall(teammateDev.id)).toBe(publishedId);
      expect(yield* versionOfInstall(workspace.id)).toBe(publishedId);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect(
    "moves the member's own dev install onto an identical preview a pull request made",
    () =>
      Effect.gen(function* () {
        const { app, publishedId, ownerDev, teammateDev } = yield* seedPreviewInstalls;
        const manifest = testManifest({ scopes: ["replies:write", "blocks:write"] });

        const fromPullRequest = yield* publishAppVersion({
          app,
          manifest,
          target: "preview",
          author: pullRequest,
        });
        const fromMember = yield* publishAppVersion({ app, manifest, target: "preview", author });

        expect(fromMember.created).toBe(false);
        expect(fromMember.version.id).toBe(fromPullRequest.version.id);
        expect(fromMember.rollout).toStrictEqual({ updated: 1, awaitingReconsent: 0 });
        expect(yield* versionOfInstall(ownerDev.id)).toBe(fromPullRequest.version.id);
        expect(yield* versionOfInstall(teammateDev.id)).toBe(publishedId);
      }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("claims manifest domains once and schedules their verification", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const app = yield* seedRegistryApp();

      yield* publishAppVersion({
        app,
        manifest: testManifest({ domains: ["acme.example.com"] }),
        target: "production",
        author,
      });
      yield* publishAppVersion({
        app,
        manifest: testManifest({ domains: ["acme.example.com"], scopes: [] }),
        target: "production",
        author,
      });
      const domains = yield* db.appDomain.findMany({ where: { appId: app.id } });
      const scheduled = yield* jobs.getScheduledJobs;

      expect(domains).toHaveLength(1);
      expect(scheduled).toStrictEqual([
        expect.objectContaining({
          jobId: "verify-app-domain",
          payload: { domainId: domains[0]?.id },
        }),
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("holds domain verification and the publish event until the version is announced", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      const app = yield* seedRegistryApp();
      const options = {
        app,
        manifest: testManifest({ domains: ["acme.example.com"] }),
        target: "production" as const,
        author,
      };
      const published = Effect.map(posthog.getCapturedEvents, (events) =>
        events.filter(({ event }) => event === "app_version_published"),
      );

      const publication = yield* commitAppVersion(options);
      const quiet = { jobs: (yield* jobs.getScheduledJobs).length, events: yield* published };

      yield* announceAppVersion({ ...options, publication });

      expect(publication).toMatchObject({ created: true, version: { status: "Published" } });
      expect(quiet).toEqual({ jobs: 0, events: [] });
      expect(yield* jobs.getScheduledJobs).toHaveLength(1);
      expect(yield* published).toHaveLength(1);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("records when a published version sets the app's icon in code", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const app = yield* seedRegistryApp();
      const icon = `appIcons/${app.id}/code/${"d".repeat(64)}.png`;

      yield* publishAppVersion({
        app,
        manifest: testManifest({ icon }),
        target: "production",
        author,
      });

      const stored = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { iconAssetId: true, iconSetInCode: true },
      });
      const events = yield* posthog.getCapturedEvents;

      expect(stored).toEqual({ iconAssetId: icon, iconSetInCode: true });
      expect(events).toContainEqual(
        expect.objectContaining({
          event: "app_version_published",
          properties: expect.objectContaining({ app_id: app.id, icon_set_in_code: true }),
        }),
      );
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("renders a newly live code icon after the version commits, once per icon", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const app = yield* seedRegistryApp();
      const settingsIcon = `appIcons/${app.id}/settings.png`;
      const icon = `appIcons/${app.id}/code/${"d".repeat(64)}.png`;
      const transforms = Effect.map(jobs.getScheduledJobs, (scheduled) =>
        scheduled.filter(({ jobId }) => jobId === "transform-image"),
      );

      yield* db.app.update({
        where: { id: app.id },
        data: { iconAssetId: settingsIcon, iconTransformedAt: new Date(0) },
      });
      yield* publishAppVersion({
        app,
        manifest: testManifest({ icon }),
        target: "preview",
        author,
      });

      const afterPreview = yield* transforms;
      const publication = yield* commitAppVersion({
        app,
        manifest: testManifest({ icon }),
        target: "production",
        author,
      });
      const beforeAnnounce = yield* transforms;
      const stored = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { iconAssetId: true, iconTransformedAt: true },
      });

      yield* announceAppVersion({
        app,
        manifest: testManifest({ icon }),
        author,
        target: "production",
        publication,
      });
      yield* publishAppVersion({
        app,
        manifest: testManifest({ icon, scopes: [] }),
        target: "production",
        author,
      });

      expect(afterPreview).toEqual([]);
      expect(beforeAnnounce).toEqual([]);
      expect(stored).toEqual({ iconAssetId: icon, iconTransformedAt: null });
      expect(yield* transforms).toStrictEqual([
        expect.objectContaining({
          payload: { target: { _tag: "app", id: app.id, previousImageKey: settingsIcon } },
        }),
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});
