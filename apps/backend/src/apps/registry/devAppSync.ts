import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { DevAppOwner } from "./devApps";
import {
  CurrentReintersectAppDeveloper,
  isReservedAppName,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppsUnavailableError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  appRuntimeSettings,
  openAppSigningSecrets,
  resumeAppInstallDeliveries,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { applyInstallConsent } from "#apps/install/consent";
import { loadInstallVersion } from "#apps/install/versions";
import { reintersectApiErrorFields } from "#public/errors";
import { dbFailure } from "./access";
import { findOrCreateDevApp } from "./devApps";
import { AppSecretStorageError } from "./errors";
import { integrationsEnabled } from "./flag";
import { manifestInvalid, syncAppManifest } from "./manifestSync";

export interface SyncDevAppOptions {
  readonly manifest: ReintersectAppManifest;
  readonly revealSigningSecret: boolean;
}

interface DevManifestOptions {
  readonly manifest: ReintersectAppManifest;
  readonly slug: string;
  readonly runtimeRoot: string;
}

interface EnsureDevInstallOptions {
  readonly app: { readonly id: string; readonly name: string };
  readonly owner: DevAppOwner;
}

const appsUnavailable = () =>
  new ReintersectAppsUnavailableError(
    reintersectApiErrorFields("Apps are not available in this workspace yet."),
  );

const devManifestOf = ({ manifest, slug, runtimeRoot }: DevManifestOptions) => {
  const baseOrigin = `https://${manifest.slug}.${runtimeRoot}`;
  const devMcp = Option.filter(
    Option.fromNullable(manifest.mcp),
    ({ url }) =>
      manifest.hosting === "reintersect" &&
      (url === baseOrigin || url.startsWith(`${baseOrigin}/`)),
  );

  return {
    ...manifest,
    slug,
    ...Option.match(devMcp, {
      onNone: () => ({}),
      onSome: (mcp) => ({
        mcp: { ...mcp, url: `https://${slug}.${runtimeRoot}${mcp.url.slice(baseOrigin.length)}` },
      }),
    }),
  };
};

const requireMemberDeveloper = Effect.gen(function* () {
  const developer = yield* CurrentReintersectAppDeveloper;

  if (developer.kind === "deploy") {
    return yield* new ReintersectAppDeployTargetForbiddenError(
      reintersectApiErrorFields("Deploy tokens cannot run a dev session. Sign in as a member."),
    );
  }

  return {
    memberId: developer.memberId,
    userId: developer.userId,
    workspaceId: developer.workspaceId,
  } satisfies DevAppOwner;
});

const requireIntegrations = Effect.fn("apps.dev.requireIntegrations")(function* (
  owner: DevAppOwner,
) {
  const db = yield* PrismaService;

  const user = yield* db.user
    .findUnique({ where: { id: owner.userId }, select: { id: true, email: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the developer")));

  if (user === null) return yield* appsUnavailable();

  const enabled = yield* integrationsEnabled({ org: { id: owner.workspaceId }, user });

  if (!enabled) return yield* appsUnavailable();
});

const ensureDevInstall = Effect.fn("apps.dev.ensureInstall")(function* ({
  app,
  owner,
}: EnsureDevInstallOptions) {
  const analytics = yield* AnalyticsService;

  const version = yield* loadInstallVersion({
    appId: app.id,
    kind: "dev",
    memberId: owner.memberId,
  });
  const consented = yield* applyInstallConsent({
    app,
    kind: "dev",
    organizationId: owner.workspaceId,
    memberId: owner.memberId,
    version,
    config: Option.none(),
  });

  yield* resumeAppInstallDeliveries(consented.installId).pipe(
    Effect.mapError(dbFailure("Failed to resume dev deliveries")),
  );
  yield* analytics
    .forSubject({ memberId: owner.memberId, orgId: owner.workspaceId, userId: owner.userId })
    .capture("app_installed", {
      app_id: app.id,
      install_id: consented.installId,
      install_kind: "dev",
      version_number: version.number,
      scope_count: version.manifest.scopes.length,
      same_workspace: true,
      previously_uninstalled: consented.previouslyUninstalled,
    })
    .pipe(Effect.when(() => consented.created));

  return consented.installId;
});

const openDevSigningSecret = Effect.fn("apps.dev.openSigningSecret")(function* (appId: string) {
  const db = yield* PrismaService;

  const envelopes = yield* db.appSecret
    .findUnique({
      where: { appId },
      select: {
        signingKeyEnvelope: true,
        previousSigningKeyEnvelope: true,
        previousSigningKeyExpiresAt: true,
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the dev app secret")));

  if (envelopes === null) return yield* new AppSecretStorageError({ operation: "open" });

  const secrets = yield* openAppSigningSecrets({ appId, ...envelopes }).pipe(
    Effect.mapError(() => new AppSecretStorageError({ operation: "open" })),
  );

  return Array.headNonEmpty(secrets);
});

export const syncDevApp = Effect.fn("apps.dev.sync")(function* ({
  manifest,
  revealSigningSecret,
}: SyncDevAppOptions) {
  const developer = yield* CurrentReintersectAppDeveloper;

  const owner = yield* requireMemberDeveloper;

  yield* requireIntegrations(owner);

  if (isReservedAppName(manifest.name)) {
    return yield* manifestInvalid("reserved-name", `The app name "${manifest.name}" is reserved`, [
      "name",
    ]);
  }

  const settings = yield* appRuntimeSettings;
  const { app, created } = yield* findOrCreateDevApp({
    owner,
    manifest,
    createdVia: developer.kind === "agent" ? "agent_builder" : "cli",
  });
  const version = yield* syncAppManifest({
    appId: app.id,
    manifest: devManifestOf({ manifest, slug: app.slug, runtimeRoot: settings.root }),
    target: "preview",
  });
  const devInstallId = yield* ensureDevInstall({ app, owner });
  const signingSecret = yield* Effect.if(
    (created || revealSigningSecret) && developer.kind === "member",
    {
      onTrue: () => openDevSigningSecret(app.id).pipe(Effect.asSome),
      onFalse: () => Effect.succeedNone,
    },
  );

  return {
    appId: app.id,
    slug: app.slug,
    clientId: app.clientId,
    devInstallId,
    ...Option.match(signingSecret, {
      onNone: () => ({}),
      onSome: (secret) => ({ signingSecret: secret }),
    }),
    version,
    playgroundUrl: `${appUrl}/dev/${app.id}`,
    created,
  };
});
