import { createHash } from "node:crypto";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { AppsDisabledError } from "#apps/registry/errors";
import { ADMIN, actingAs, MEMBER, OWNER } from "#apps/registry/testFixtures";
import {
  AppInstallConfigInvalidError,
  AppInstallLinkInvalidError,
  AppInstallNotFoundError,
  AppInstallNotPermittedError,
  AppNotInstallableError,
  AppReconsentNotRequiredError,
} from "./errors";
import { AppInstallsRPCLive } from "./handlers";
import { AppInstallsRPC } from "./rpc";
import {
  CODE_CHALLENGE,
  codeFrom,
  InstallTestLayer,
  installLink,
  REDIRECT_URI,
  seedAppVersion,
  seedInstallableApp,
} from "./testFixtures";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(flagState.enabled),
}));

const requestInstall = AppInstallsRPC.accessHandler("GetAppInstallRequest").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const approveInstall = AppInstallsRPC.accessHandler("ApproveAppInstall").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const denyInstall = AppInstallsRPC.accessHandler("DenyAppInstall").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const requestReconsent = AppInstallsRPC.accessHandler("GetAppReconsentRequest").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const approveReconsent = AppInstallsRPC.accessHandler("ApproveAppReconsent").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const uninstall = AppInstallsRPC.accessHandler("UninstallApp").pipe(
  Effect.provide(AppInstallsRPCLive),
);

const consentManifest = {
  scopes: ["replies:write", "blocks:write"],
  domains: ["acme.example.com"],
  events: ["decision.published"],
  installConfig: {
    type: "object",
    properties: { channel: { type: "string" }, retries: { type: "integer" } },
    required: ["channel"],
    additionalProperties: false,
  },
  blocks: [
    {
      type: "deploy",
      title: "Deploy",
      insertable: true,
      reopenable: false,
      props: { type: "object" },
      state: { type: "object" },
      inputs: {},
      sections: [],
      actions: [
        {
          name: "rollback",
          description: "Roll the service back to the previous deploy.",
          hints: { readOnly: false, destructive: true, idempotent: false },
          scopes: [],
          agent: true,
        },
        {
          name: "logs.view-recent",
          hints: { readOnly: true, destructive: false, idempotent: true },
          scopes: [],
          agent: false,
        },
      ],
    },
  ],
} as const;

describe("AppInstallsRPC consent request", () => {
  it.effect("describes the requested access and lets only workspace admins approve", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app } = yield* seedInstallableApp({ manifest: consentManifest });

      yield* db.appDomain.create({
        data: {
          appId: app.id,
          domain: "acme.example.com",
          method: "DnsTxt",
          token: "t",
          verifiedAt: new Date(),
        },
      });

      const asMember = yield* requestInstall.pipe(Effect.provide(actingAs(MEMBER)));
      const asAdmin = yield* requestInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const memberView = yield* asMember(installLink(app.clientId), Headers.empty);
      const adminView = yield* asAdmin(installLink(app.clientId), Headers.empty);

      expect(memberView).toMatchObject({ canApprove: false, devInstallAvailable: false });
      expect(adminView).toMatchObject({
        kind: "workspace",
        canApprove: true,
        devInstallAvailable: true,
        existing: null,
        configuredKeys: [],
        redirectOrigin: "https://acme.example.com",
        app: { id: app.id, sameWorkspace: true, distribution: "private", hosting: "self" },
        version: { number: 1 },
        installConfig: { required: ["channel"] },
        access: {
          scopes: ["replies:write", "blocks:write"],
          events: ["decision.published"],
          domains: [{ domain: "acme.example.com", verified: true }],
          actions: [
            {
              blockType: "deploy",
              name: "rollback",
              title: "Rollback",
              description: "Roll the service back to the previous deploy.",
              readOnly: false,
              destructive: true,
            },
            {
              blockType: "deploy",
              name: "logs.view-recent",
              title: "Logs view recent",
              description: null,
              readOnly: true,
            },
          ],
        },
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("refuses unknown clients, unregistered redirect URIs and non-S256 challenges", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp();

      const request = yield* requestInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const link = installLink(app.clientId);
      const unknown = yield* Effect.exit(
        request({ ...link, clientId: "rac_nobody" }, Headers.empty),
      );
      const redirect = yield* Effect.exit(
        request({ ...link, redirectUri: `${REDIRECT_URI}/` }, Headers.empty),
      );
      const plain = yield* Effect.exit(
        request({ ...link, codeChallengeMethod: "plain" }, Headers.empty),
      );
      const short = yield* Effect.exit(request({ ...link, codeChallenge: "short" }, Headers.empty));

      expect(unknown).toStrictEqual(
        Exit.fail(new AppInstallLinkInvalidError({ reason: "unknown-client" })),
      );
      expect(redirect).toStrictEqual(
        Exit.fail(new AppInstallLinkInvalidError({ reason: "redirect-uri-mismatch" })),
      );
      expect(plain).toStrictEqual(
        Exit.fail(new AppInstallLinkInvalidError({ reason: "unsupported-challenge-method" })),
      );
      expect(short).toStrictEqual(
        Exit.fail(new AppInstallLinkInvalidError({ reason: "invalid-challenge" })),
      );
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("keeps private apps in their workspace and offers link apps elsewhere", () =>
    Effect.gen(function* () {
      const { app: privateApp } = yield* seedInstallableApp({
        slug: "sandbox-private",
        organizationId: SANDBOX_ORG_ID,
      });
      const { app: linkApp } = yield* seedInstallableApp({
        slug: "sandbox-link",
        organizationId: SANDBOX_ORG_ID,
        distribution: "Link",
      });
      const { app: unpublished } = yield* seedInstallableApp({
        slug: "acme-preview",
        status: "Preview",
      });

      const request = yield* requestInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const requestAsOwner = yield* requestInstall.pipe(Effect.provide(actingAs(OWNER)));
      const refused = yield* Effect.exit(request(installLink(privateApp.clientId), Headers.empty));
      const offered = yield* request(installLink(linkApp.clientId), Headers.empty);
      const dev = yield* Effect.exit(
        request({ ...installLink(linkApp.clientId), kind: "dev" }, Headers.empty),
      );
      const notYet = yield* Effect.exit(request(installLink(unpublished.clientId), Headers.empty));
      const preview = yield* requestAsOwner(
        { ...installLink(unpublished.clientId), kind: "dev" },
        Headers.empty,
      );

      expect(refused).toStrictEqual(
        Exit.fail(new AppNotInstallableError({ appId: privateApp.id, reason: "private" })),
      );
      expect(dev).toStrictEqual(
        Exit.fail(new AppNotInstallableError({ appId: linkApp.id, reason: "dev-unavailable" })),
      );
      expect(offered).toMatchObject({
        canApprove: true,
        devInstallAvailable: false,
        app: { sameWorkspace: false, distribution: "link" },
      });
      expect(notYet).toStrictEqual(
        Exit.fail(new AppNotInstallableError({ appId: unpublished.id, reason: "unpublished" })),
      );
      expect(preview).toMatchObject({ kind: "dev", canApprove: true, version: { number: 1 } });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("offers dev installs the newest published version or the member's own preview", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp();
      const preview = (number: number, createdByMemberId: string | null) =>
        seedAppVersion({
          appId: app.id,
          number,
          status: "Preview",
          manifest: {},
          createdByMemberId,
        });

      yield* preview(2, OWNER.memberId);
      yield* preview(3, null);
      yield* preview(4, ADMIN.memberId);

      const devVersionFor = (member: typeof OWNER) =>
        requestInstall.pipe(
          Effect.provide(actingAs(member)),
          Effect.flatMap((request) =>
            request({ ...installLink(app.clientId), kind: "dev" }, Headers.empty),
          ),
          Effect.map(({ version }) => version.number),
        );

      expect(yield* devVersionFor(OWNER)).toBe(2);
      expect(yield* devVersionFor(ADMIN)).toBe(4);
      expect(yield* devVersionFor(MEMBER)).toBe(1);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("never offers a dev install another member's preview of an unpublished app", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp({ status: "Preview" });
      const devRequestFor = (member: typeof OWNER) =>
        requestInstall.pipe(
          Effect.provide(actingAs(member)),
          Effect.flatMap((request) =>
            request({ ...installLink(app.clientId), kind: "dev" }, Headers.empty),
          ),
          Effect.exit,
        );

      const own = yield* devRequestFor(OWNER);
      const other = yield* devRequestFor(ADMIN);

      expect(Exit.isSuccess(own)).toBe(true);
      expect(other).toStrictEqual(
        Exit.fail(new AppNotInstallableError({ appId: app.id, reason: "unpublished" })),
      );
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("is unavailable while the integrations flag is off", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp();

      const request = yield* requestInstall.pipe(Effect.provide(actingAs(ADMIN)));

      flagState.enabled = false;

      const exit = yield* Effect.exit(request(installLink(app.clientId), Headers.empty));

      flagState.enabled = true;

      expect(exit).toStrictEqual(Exit.fail(new AppsDisabledError()));
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});

describe("AppInstallsRPC approval", () => {
  it.effect("installs once with an actor, config, app.installed delivery and a hashed code", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { app, version } = yield* seedInstallableApp({
        manifest: { ...consentManifest, events: ["app.installed", "decision.published"] },
      });

      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const payload = {
        ...installLink(app.clientId),
        state: "csrf-123",
        config: { channel: "#deploys", retries: 2 },
      };
      const first = yield* approve(payload, Headers.empty);
      const second = yield* approve(payload, Headers.empty);
      const install = yield* db.appInstall.findUniqueOrThrow({
        where: { id: first.installId },
        include: { config: true, actor: true },
      });
      const deliveries = yield* db.appDelivery.findMany({ where: { installId: install.id } });
      const codes = yield* db.appAuthorizationCode.findMany({ where: { appId: app.id } });
      const redirect = new URL(first.redirectUrl);
      const code = codeFrom(first.redirectUrl);
      const installed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "app_installed",
      );

      expect(second.installId).toBe(first.installId);
      expect(`${redirect.origin}${redirect.pathname}`).toBe(REDIRECT_URI);
      expect(redirect.searchParams.get("state")).toBe("csrf-123");
      expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(install).toMatchObject({
        kind: "Workspace",
        status: "Active",
        memberId: null,
        versionId: version.id,
        installedByMemberId: ADMIN.memberId,
        scopes: ["replies:write", "blocks:write"],
        config: { settings: { channel: "#deploys", retries: 2 } },
        actor: { kind: "app", appInstallId: install.id, displayName: "Acme Deploys" },
      });
      expect(deliveries).toHaveLength(1);
      expect(deliveries[0]).toMatchObject({
        class: "Lifecycle",
        type: "app.installed",
        status: "Pending",
        payload: {
          scopes: ["replies:write", "blocks:write"],
          config: { channel: "#deploys", retries: 2 },
          version: 1,
        },
      });
      expect(codes).toHaveLength(2);
      expect(codes).toContainEqual(
        expect.objectContaining({
          codeHash: createHash("sha256").update(code).digest("hex"),
          codeChallenge: CODE_CHALLENGE,
          redirectUri: REDIRECT_URI,
          installId: install.id,
          memberId: ADMIN.memberId,
          consumedAt: null,
        }),
      );
      expect(JSON.stringify(codes)).not.toContain(code);
      expect(installed).toHaveLength(1);
      expect(installed[0]).toMatchObject({
        distinctId: ADMIN.userId,
        properties: expect.objectContaining({
          app_id: app.id,
          install_id: install.id,
          install_kind: "workspace",
          version_number: 1,
          scope_count: 2,
          same_workspace: true,
          previously_uninstalled: false,
        }),
      });
      expect(
        (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "app_reconsent_approved",
        ),
      ).toHaveLength(0);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("marks an install after an uninstall as previously uninstalled", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { app } = yield* seedInstallableApp();
      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const remove = yield* uninstall.pipe(Effect.provide(actingAs(ADMIN)));
      const first = yield* approve({ ...installLink(app.clientId), config: {} }, Headers.empty);

      yield* remove({ installId: first.installId }, Headers.empty);

      const second = yield* approve({ ...installLink(app.clientId), config: {} }, Headers.empty);
      const installed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "app_installed",
      );

      expect(second.installId).not.toBe(first.installId);
      expect(installed.map(({ properties }) => properties)).toEqual([
        expect.objectContaining({ install_id: first.installId, previously_uninstalled: false }),
        expect.objectContaining({ install_id: second.installId, previously_uninstalled: true }),
      ]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("records an install link approval of an install awaiting reconsent as reconsent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { app } = yield* seedInstallableApp();
      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const { installId } = yield* approve(
        { ...installLink(app.clientId), config: {} },
        Headers.empty,
      );

      yield* db.appVersion.updateMany({ where: { appId: app.id }, data: { status: "Superseded" } });

      const widened = yield* seedAppVersion({
        appId: app.id,
        number: 2,
        status: "Published",
        manifest: { slug: "acme-deploys", scopes: ["replies:write", "notifications:write"] },
      });

      yield* db.appInstall.update({
        where: { id: installId },
        data: { status: "AwaitingReconsent" },
      });
      yield* approve({ ...installLink(app.clientId), config: {} }, Headers.empty);

      const events = (yield* posthog.getCapturedEvents).filter(({ event }) =>
        ["app_installed", "app_reconsent_approved"].includes(event),
      );

      expect(events.map(({ event }) => event)).toEqual(["app_installed", "app_reconsent_approved"]);
      expect(events[1]).toMatchObject({
        distinctId: ADMIN.userId,
        properties: expect.objectContaining({
          app_id: app.id,
          install_id: installId,
          version_id: widened.id,
          version_number: 2,
          previous_version_number: 1,
          scope_count: 2,
        }),
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("lets members dev-install their own apps but never approve workspace installs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app } = yield* seedInstallableApp({ ownerMemberId: MEMBER.memberId });

      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(MEMBER)));
      const workspace = yield* Effect.exit(
        approve({ ...installLink(app.clientId), config: {} }, Headers.empty),
      );
      const dev = yield* approve(
        { ...installLink(app.clientId), kind: "dev", config: {} },
        Headers.empty,
      );
      const install = yield* db.appInstall.findUniqueOrThrow({ where: { id: dev.installId } });

      expect(workspace).toStrictEqual(
        Exit.fail(new AppInstallNotPermittedError({ kind: "workspace" })),
      );
      expect(install).toMatchObject({ kind: "DevMember", memberId: MEMBER.memberId });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("still installs when analytics capture fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { app } = yield* seedInstallableApp();
      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));

      yield* posthog.failCaptures;

      const { installId } = yield* approve(
        { ...installLink(app.clientId), config: {} },
        Headers.empty,
      );

      expect(yield* db.appInstall.count({ where: { id: installId, status: "Active" } })).toBe(1);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("rejects install config that misses keys, has wrong types or unknown keys", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app } = yield* seedInstallableApp({ manifest: consentManifest });

      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(OWNER)));
      const exit = yield* Effect.exit(
        approve(
          { ...installLink(app.clientId), config: { retries: "two", extra: true } },
          Headers.empty,
        ),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new AppInstallConfigInvalidError({
            issues: [
              { key: "channel", problem: "missing" },
              { key: "extra", problem: "unknown" },
              { key: "retries", problem: "type" },
            ],
          }),
        ),
      );
      expect(yield* db.appInstall.count({ where: { appId: app.id } })).toBe(0);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("denies with access_denied and the state, never to an unregistered URI", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { app } = yield* seedInstallableApp();

      const deny = yield* denyInstall.pipe(Effect.provide(actingAs(MEMBER)));
      const denied = yield* deny(
        { clientId: app.clientId, redirectUri: REDIRECT_URI, state: "csrf-123" },
        Headers.empty,
      );
      const elsewhere = yield* Effect.exit(
        deny({ clientId: app.clientId, redirectUri: "https://evil.example.com/cb" }, Headers.empty),
      );
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "app_install_denied",
      );

      expect(denied.redirectUrl).toBe(`${REDIRECT_URI}?error=access_denied&state=csrf-123`);
      expect(elsewhere).toStrictEqual(
        Exit.fail(new AppInstallLinkInvalidError({ reason: "redirect-uri-mismatch" })),
      );
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        distinctId: MEMBER.userId,
        properties: expect.objectContaining({
          app_id: app.id,
          same_workspace: true,
          workspace_admin: false,
        }),
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("still denies when analytics capture fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { app } = yield* seedInstallableApp();
      const deny = yield* denyInstall.pipe(Effect.provide(actingAs(ADMIN)));

      yield* posthog.failCaptures;

      const denied = yield* deny(
        { clientId: app.clientId, redirectUri: REDIRECT_URI },
        Headers.empty,
      );

      expect(denied.redirectUrl).toBe(`${REDIRECT_URI}?error=access_denied`);
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});

describe("AppInstallsRPC reconsent and uninstall", () => {
  it.effect(
    "moves an install awaiting reconsent to the published version after admin consent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { app } = yield* seedInstallableApp();
        const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
        const { installId } = yield* approve(
          { ...installLink(app.clientId), config: {} },
          Headers.empty,
        );

        yield* db.appVersion.updateMany({
          where: { appId: app.id },
          data: { status: "Superseded" },
        });

        const widened = yield* seedAppVersion({
          appId: app.id,
          number: 2,
          status: "Published",
          manifest: { slug: "acme-deploys", scopes: ["replies:write", "notifications:write"] },
        });

        yield* db.appInstall.update({
          where: { id: installId },
          data: { status: "AwaitingReconsent" },
        });

        const asMember = yield* approveReconsent.pipe(Effect.provide(actingAs(MEMBER)));
        const request = yield* requestReconsent.pipe(Effect.provide(actingAs(ADMIN)));
        const consent = yield* approveReconsent.pipe(Effect.provide(actingAs(ADMIN)));
        const refused = yield* Effect.exit(asMember({ installId }, Headers.empty));
        const view = yield* request({ installId }, Headers.empty);
        const approved = yield* consent({ installId }, Headers.empty);
        const again = yield* Effect.exit(consent({ installId }, Headers.empty));
        const install = yield* db.appInstall.findUniqueOrThrow({ where: { id: installId } });

        expect(refused).toStrictEqual(
          Exit.fail(new AppInstallNotPermittedError({ kind: "workspace" })),
        );
        expect(view).toMatchObject({
          currentVersion: { number: 1 },
          version: { id: widened.id, number: 2 },
          added: { scopes: ["notifications:write"] },
          canApprove: true,
        });
        expect(approved).toStrictEqual({
          installId,
          status: "active",
          versionNumber: 2,
          scopes: ["replies:write", "notifications:write"],
        });
        expect(again).toStrictEqual(Exit.fail(new AppReconsentNotRequiredError({ installId })));
        expect(install).toMatchObject({
          status: "Active",
          versionId: widened.id,
          scopes: ["replies:write", "notifications:write"],
        });
      }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("revokes on uninstall with app.uninstalled in the same transaction", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      const { app } = yield* seedInstallableApp({ manifest: { events: ["app.uninstalled"] } });
      const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
      const { installId } = yield* approve(
        { ...installLink(app.clientId), config: {} },
        Headers.empty,
      );

      const asMember = yield* uninstall.pipe(Effect.provide(actingAs(MEMBER)));
      const asAdmin = yield* uninstall.pipe(Effect.provide(actingAs(ADMIN)));
      const refused = yield* Effect.exit(asMember({ installId }, Headers.empty));

      yield* asAdmin({ installId }, Headers.empty);

      const twice = yield* Effect.exit(asAdmin({ installId }, Headers.empty));
      const install = yield* db.appInstall.findUniqueOrThrow({
        where: { id: installId },
        include: { actor: true },
      });
      const uninstalled = yield* db.appDelivery.findMany({
        where: { installId, type: "app.uninstalled" },
      });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "app_uninstalled",
      );

      expect(refused).toStrictEqual(
        Exit.fail(new AppInstallNotPermittedError({ kind: "workspace" })),
      );
      expect(twice).toStrictEqual(Exit.fail(new AppInstallNotFoundError({ installId })));
      expect(install.status).toBe("Revoked");
      expect(install.revokedAt).not.toBeNull();
      expect(install.actor).toMatchObject({ appInstallId: installId });
      expect(uninstalled).toHaveLength(1);
      expect(uninstalled[0]).toMatchObject({ payload: { reason: "uninstalled" } });
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        app_id: app.id,
        install_id: installId,
        install_kind: "workspace",
      });
      expect(yield* db.appInstall.count({ where: { organizationId: REINTERSECT_ORG_ID } })).toBe(1);
      expect(
        (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "remove-app-install-objects-from-meilisearch",
        ),
      ).toEqual([expect.objectContaining({ payload: { installIds: [installId] } })]);
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
