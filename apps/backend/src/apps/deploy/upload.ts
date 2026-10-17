import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { AppVersionAuthor, AppVersionBundle, PublishableApp } from "#apps/registry/types";
import type { DeployAppVersionOptions } from "./types";
import { FileSystem } from "@effect/platform";
import { ReintersectAppBundleInvalidError } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { AppRuntime } from "@reintersect/effect/services";
import { Effect } from "effect";
import { rememberAgentDeploy } from "#apps/builder/previews";
import { releaseManifestFor } from "#apps/registry/devManifest";
import { promoteHostedVersion, stageHostedVersion } from "#apps/registry/hostedPublish";
import {
  loadDeveloperApp,
  requireDeveloperTarget,
  toWireAppVersion,
} from "#apps/registry/manifestSync";
import {
  announceReleasedVersion,
  commitAppVersion,
  scheduleVersionJobs,
} from "#apps/registry/publish";
import { versionCreatedVia } from "#apps/registry/publishAnalytics";
import { captureAppHostedDeployed } from "#apps/runtime/analytics";
import { deployHostedVersion } from "#apps/runtime/deploy";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { checkHostedRelease } from "./hostedRelease";

interface HostedVersionOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly author: AppVersionAuthor;
  readonly bundle: AppVersionBundle;
}

const STORAGE_UNAVAILABLE = "App storage is temporarily unavailable.";
const RUNTIME_UNAVAILABLE = "The hosted runtime is temporarily unavailable. Retry the deploy.";

const BUNDLE_INVALID = {
  Empty: { reason: "empty", message: "The bundle is empty." },
  TooLarge: { reason: "too-large", message: "The bundle is larger than 10 MB." },
  DigestMismatch: { reason: "not-a-module", message: "The bundle could not be stored intact." },
} as const;

const unavailable = (message: string) =>
  new ReintersectApiServiceUnavailableError(reintersectApiErrorFields(message));

const previewHostedVersion = Effect.fn("apps.deploy.preview")(function* (
  options: HostedVersionOptions,
) {
  const publication = yield* commitAppVersion({ ...options, target: "preview" }).pipe(
    Effect.mapError(() => unavailable(STORAGE_UNAVAILABLE)),
  );

  yield* scheduleVersionJobs(publication);
  yield* Effect.when(
    captureAppHostedDeployed({
      versionId: publication.version.id,
      target: "preview",
      source: "deploy",
      createdVia: versionCreatedVia(options.author),
    }),
    () => publication.created,
  );

  return publication;
});

const releaseHostedVersion = Effect.fn("apps.deploy.release")(function* ({
  app,
  manifest,
  author,
  bundle,
}: HostedVersionOptions) {
  const staged = yield* stageHostedVersion({ app, manifest, author, bundle }).pipe(
    Effect.mapError(() => unavailable(STORAGE_UNAVAILABLE)),
  );

  yield* deployHostedVersion(staged.id, versionCreatedVia(author)).pipe(
    Effect.catchTag("AppVersionNotDeployableError", (error) => Effect.die(error)),
    Effect.tapError((cause) =>
      Effect.logError("Hosted app deploy failed", { versionId: staged.id, cause }),
    ),
    Effect.mapError(() => unavailable(RUNTIME_UNAVAILABLE)),
  );

  const publication = yield* promoteHostedVersion({ app, manifest, staged }).pipe(
    Effect.mapError(() => unavailable(STORAGE_UNAVAILABLE)),
  );

  yield* scheduleVersionJobs(publication);
  yield* announceReleasedVersion({ app, manifest, author, target: "production", publication });

  return publication;
});

export const deployAppVersion = Effect.fn("apps.deploy.version")(function* ({
  appId,
  manifest,
  target,
  compatDate,
  bundlePath,
}: DeployAppVersionOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const runtime = yield* AppRuntime;

  const { app, author } = yield* loadDeveloperApp(appId);
  const released = yield* releaseManifestFor({ app, manifest });

  yield* requireDeveloperTarget(target);
  yield* checkHostedRelease({ app, manifest: released, target });

  const bundle = yield* fileSystem
    .readFile(bundlePath)
    .pipe(Effect.mapError(() => internalError("The bundle could not be read.")));
  const uploaded = yield* runtime.uploadBundle(bundle).pipe(
    Effect.catchTags({
      AppBundleInvalidError: ({ reason }) =>
        Effect.fail(
          new ReintersectAppBundleInvalidError({
            ...reintersectApiErrorFields(BUNDLE_INVALID[reason].message, ["bundle"]),
            reason: BUNDLE_INVALID[reason].reason,
          }),
        ),
      AppRuntimeCloudflareError: () => Effect.fail(unavailable(RUNTIME_UNAVAILABLE)),
      AppRuntimeConfigurationError: () => Effect.fail(unavailable(RUNTIME_UNAVAILABLE)),
    }),
  );
  const options = { app, manifest: released, author, bundle: { sha: uploaded.sha, compatDate } };
  const publication = yield* Effect.if(target === "production", {
    onTrue: () => releaseHostedVersion(options),
    onFalse: () => previewHostedVersion(options),
  });

  yield* Effect.annotateCurrentSpan({
    "app.id": app.id,
    "app.version_id": publication.version.id,
    "app.deploy.target": target,
  });
  yield* rememberAgentDeploy(publication);

  return toWireAppVersion(publication);
});
