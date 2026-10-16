import type { AppHostedDeployment, AppRuntimeKillTarget } from "./types";
import { createHash } from "node:crypto";
import { REINTERSECT_APP_BUNDLE_MAX_BYTES } from "@reintersect/api/apps";
import { reintersectAppScriptName } from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import { Context, Effect, Either, Option } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { CloudflareAppsClient } from "./cloudflare";
import { loadAppRuntimeEnvSource, openAppRuntimeEnv } from "./env";
import { appRuntimeDispatchUrl, appRuntimeSettings } from "./environment";
import { AppBundleInvalidError, AppVersionNotDeployableError } from "./errors";
import { appKillTag, appScriptTags } from "./target";

const DEPLOYABLE_VERSION_SELECT = {
  id: true,
  number: true,
  status: true,
  bundleSha: true,
  compatDate: true,
  app: { select: { id: true, organizationId: true, hosting: true, archivedAt: true } },
} as const;

const LIVE_INSTALL_STATUSES = ["Active", "AwaitingReconsent", "Suspended"] as const;

const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export class AppRuntime extends Effect.Service<AppRuntime>()("@reintersect/effect/AppRuntime", {
  dependencies: [CloudflareAppsClient.Default, AppSecretsEncryption.Default],
  effect: Effect.gen(function* () {
    const db = yield* PrismaService;
    const cloudflare = yield* CloudflareAppsClient;
    const encryption = yield* AppSecretsEncryption;

    const settings = yield* appRuntimeSettings;
    const services = Context.make(PrismaService, db).pipe(
      Context.add(AppSecretsEncryption, encryption),
    );

    const deployableVersion = Effect.fn("appRuntime.deployableVersion")(function* (
      versionId: string,
    ) {
      const notDeployable = (reason: AppVersionNotDeployableError["reason"]) =>
        new AppVersionNotDeployableError({ versionId, reason });

      const version = yield* db.appVersion
        .findUnique({ where: { id: versionId }, select: DEPLOYABLE_VERSION_SELECT })
        .pipe(
          Effect.flatMap(Effect.fromNullable),
          Effect.catchTag("NoSuchElementException", () => Effect.fail(notDeployable("NotFound"))),
        );

      if (version.app.hosting !== "Hosted") return yield* notDeployable("NotHosted");
      if (version.app.archivedAt !== null) return yield* notDeployable("Archived");
      if (version.status === "Preview") return yield* notDeployable("Preview");

      const bundle = yield* Option.all({
        sha: Option.fromNullable(version.bundleSha),
        compatibilityDate: Option.fromNullable(version.compatDate),
      }).pipe(Either.fromOption(() => notDeployable("MissingBundle")));

      return { ...version, bundle };
    });

    const deployVersion = Effect.fn("appRuntime.deployVersion")(function* (versionId: string) {
      const version = yield* deployableVersion(versionId);

      yield* Effect.annotateCurrentSpan({ "app.id": version.app.id, "app.version_id": versionId });

      const script = reintersectAppScriptName({ appId: version.app.id, number: version.number });
      const bytes = yield* cloudflare.getBundle({
        bucket: settings.bundleBucket,
        sha: version.bundle.sha,
      });

      if (sha256Hex(bytes) !== version.bundle.sha) {
        return yield* new AppBundleInvalidError({ reason: "DigestMismatch" });
      }

      const source = yield* loadAppRuntimeEnvSource({
        appId: version.app.id,
        environment: "Production",
      });
      const bindings = yield* openAppRuntimeEnv(source);

      yield* cloudflare.putScript({
        namespace: settings.namespace,
        script,
        bundle: bytes,
        compatibilityDate: version.bundle.compatibilityDate,
        bindings,
        tags: appScriptTags({
          appId: version.app.id,
          organizationId: version.app.organizationId,
          versionId,
        }),
        tailConsumer: settings.tailConsumer,
      });

      return {
        appId: version.app.id,
        organizationId: version.app.organizationId,
        versionId,
        versionNumber: version.number,
        script,
      } satisfies AppHostedDeployment;
    }, Effect.provide(services));

    return {
      settings,
      uploadBundle: Effect.fn("appRuntime.uploadBundle")(function* (bytes: Uint8Array) {
        if (bytes.byteLength === 0) return yield* new AppBundleInvalidError({ reason: "Empty" });
        if (bytes.byteLength > REINTERSECT_APP_BUNDLE_MAX_BYTES) {
          return yield* new AppBundleInvalidError({ reason: "TooLarge" });
        }

        const sha = sha256Hex(bytes);

        yield* cloudflare.putBundle({ bucket: settings.bundleBucket, sha, bytes });

        return { sha };
      }),
      deployVersion,
      redeployApp: Effect.fn("appRuntime.redeployApp")(function* (appId: string) {
        const versions = yield* db.appVersion.findMany({
          where: {
            appId,
            bundleSha: { not: null },
            OR: [
              { status: "Published" },
              {
                status: "Superseded",
                installs: { some: { status: { in: [...LIVE_INSTALL_STATUSES] } } },
              },
            ],
          },
          orderBy: { number: "desc" },
          select: { id: true },
        });

        return yield* Effect.forEach(versions, ({ id }) => deployVersion(id));
      }),
      kill: Effect.fn("appRuntime.kill")(function* (target: AppRuntimeKillTarget) {
        yield* cloudflare.deleteScripts({ namespace: settings.namespace, tag: appKillTag(target) });
      }),
      previewUrl: (previewId: string) =>
        appRuntimeDispatchUrl(settings, { kind: "preview", previewId }),
    };
  }),
}) {}
