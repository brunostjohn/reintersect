import type { AppInstallKindWire, InstallTargetVersion, LiveAppInstall } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";

interface CaptureAppInstalledOptions {
  readonly appId: string;
  readonly installId: string;
  readonly kind: AppInstallKindWire;
  readonly versionNumber: number;
  readonly scopeCount: number;
  readonly sameWorkspace: boolean;
  readonly previouslyUninstalled: boolean;
}

interface CaptureAppInstallDeniedOptions {
  readonly appId: string;
  readonly sameWorkspace: boolean;
  readonly workspaceAdmin: boolean;
}

interface CaptureAppReconsentApprovedOptions {
  readonly appId: string;
  readonly installId: string;
  readonly versionId: string;
  readonly versionNumber: number;
  readonly previousVersionNumber: number;
  readonly scopeCount: number;
}

interface CaptureAppUninstalledOptions {
  readonly appId: string;
  readonly installId: string;
  readonly kind: AppInstallKindWire;
  readonly installedAt: Date;
}

const captureAppInstalled = Effect.fn("apps.install.captureInstalled")(function* (
  options: CaptureAppInstalledOptions,
) {
  const analytics = yield* AnalyticsService;
  const current = yield* CurrentOrgAndMember;

  yield* analytics.sessionFromAuth(current).capture("app_installed", {
    app_id: options.appId,
    install_id: options.installId,
    install_kind: options.kind,
    version_number: options.versionNumber,
    scope_count: options.scopeCount,
    same_workspace: options.sameWorkspace,
    previously_uninstalled: options.previouslyUninstalled,
  });
});

export const captureAppInstallDenied = Effect.fn("apps.install.captureDenied")(function* (
  options: CaptureAppInstallDeniedOptions,
) {
  const analytics = yield* AnalyticsService;
  const current = yield* CurrentOrgAndMember;

  yield* analytics.sessionFromAuth(current).capture("app_install_denied", {
    app_id: options.appId,
    same_workspace: options.sameWorkspace,
    workspace_admin: options.workspaceAdmin,
  });
});

const captureAppReconsentApproved = Effect.fn("apps.install.captureReconsentApproved")(function* (
  options: CaptureAppReconsentApprovedOptions,
) {
  const analytics = yield* AnalyticsService;
  const current = yield* CurrentOrgAndMember;

  yield* analytics.sessionFromAuth(current).capture("app_reconsent_approved", {
    app_id: options.appId,
    install_id: options.installId,
    version_id: options.versionId,
    version_number: options.versionNumber,
    previous_version_number: options.previousVersionNumber,
    scope_count: options.scopeCount,
  });
});

export const captureAppUninstalled = Effect.fn("apps.install.captureUninstalled")(function* (
  options: CaptureAppUninstalledOptions,
) {
  const analytics = yield* AnalyticsService;
  const current = yield* CurrentOrgAndMember;

  const nowMs = yield* Clock.currentTimeMillis;
  const installedFor = Duration.millis(Math.max(0, nowMs - options.installedAt.getTime()));

  yield* analytics.sessionFromAuth(current).capture("app_uninstalled", {
    app_id: options.appId,
    install_id: options.installId,
    install_kind: options.kind,
    installed_days: Math.floor(Duration.toDays(installedFor)),
  });
});

interface CaptureInstallConsentOptions {
  readonly appId: string;
  readonly kind: AppInstallKindWire;
  readonly version: InstallTargetVersion;
  readonly sameWorkspace: boolean;
  readonly consented: {
    readonly installId: string;
    readonly previouslyUninstalled: boolean;
    readonly replaced: Option.Option<LiveAppInstall>;
  };
}

export const captureInstallConsent = ({
  appId,
  kind,
  version,
  sameWorkspace,
  consented,
}: CaptureInstallConsentOptions) =>
  Option.match(consented.replaced, {
    onNone: () =>
      captureAppInstalled({
        appId,
        installId: consented.installId,
        kind,
        versionNumber: version.number,
        scopeCount: version.manifest.scopes.length,
        sameWorkspace,
        previouslyUninstalled: consented.previouslyUninstalled,
      }),
    onSome: (replaced) =>
      captureAppReconsentApproved({
        appId,
        installId: consented.installId,
        versionId: version.id,
        versionNumber: version.number,
        previousVersionNumber: replaced.version.number,
        scopeCount: version.manifest.scopes.length,
      }).pipe(Effect.when(() => replaced.status === "AwaitingReconsent")),
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not capture the app install consent",
      context: { appId, installId: consented.installId },
    }),
  );
