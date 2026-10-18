import type { ReintersectAppDispatchTarget } from "@reintersect/api/apps/runtime";
import type { AppDeliveryContext } from "#services/apps/delivery/types";
import {
  REINTERSECT_APP_DISPATCH_TARGET_VERSION,
  ReintersectAppDispatchTargetSchema,
  reintersectAppScriptName,
  reintersectAppSocketEgresses,
} from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Layer, Option, Schema } from "effect";
import { AppHostedRuntimeUnavailableError } from "#services/apps/delivery/errors";
import { AppHostedRoutes } from "#services/apps/delivery/seams";
import { appRuntimeEnvDigest, loadAppRuntimeEnvSource } from "./env";
import { appRuntimeDispatchUrl, appRuntimeSettings } from "./environment";
import { AppVersionNotDeployableError } from "./errors";

const StoredManifestEgressSchema = Schema.Struct({ egressHosts: Schema.Array(Schema.String) });

export const AppHostedRoutesLive = Layer.effect(
  AppHostedRoutes,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const settings = yield* appRuntimeSettings;

    const egressHostsOf = Effect.fn("appHostedRoutes.egressHosts")(function* (versionId: string) {
      const stored = yield* db.appVersion.findUnique({
        where: { id: versionId },
        select: { manifest: true },
      });

      return yield* Schema.decodeUnknown(StoredManifestEgressSchema)(stored?.manifest).pipe(
        Effect.map(({ egressHosts }) => egressHosts),
      );
    });

    const bundleOf = Effect.fn("appHostedRoutes.bundle")(function* ({
      app,
      version,
    }: Pick<AppDeliveryContext, "app" | "version">) {
      const bundle = yield* Option.all({
        bundleSha: Option.fromNullable(version.bundleSha),
        compatibilityDate: Option.fromNullable(version.compatDate),
      }).pipe(
        Either.fromOption(
          () =>
            new AppVersionNotDeployableError({ versionId: version.id, reason: "MissingBundle" }),
        ),
      );
      const source = yield* loadAppRuntimeEnvSource({
        appId: app.id,
        environment: version.status === "Preview" ? "Preview" : "Production",
      });

      return { ...bundle, envDigest: appRuntimeEnvDigest(source) };
    });

    const targetOf = Effect.fn("appHostedRoutes.target")(function* ({
      app,
      install,
      version,
    }: AppDeliveryContext) {
      const egressHosts = yield* egressHostsOf(version.id);
      const identity = {
        v: REINTERSECT_APP_DISPATCH_TARGET_VERSION,
        appId: app.id,
        installId: install.id,
        versionId: version.id,
        egressHosts,
      };

      if (version.status !== "Preview") {
        const script = reintersectAppScriptName({ appId: app.id, number: version.number });
        const opensSockets = reintersectAppSocketEgresses(egressHosts).length > 0;
        const bundle = yield* Effect.when(bundleOf({ app, version }), () => opensSockets);

        return {
          kind: "published",
          ...identity,
          script,
          ...Option.match(bundle, { onNone: () => ({}), onSome: (loaded) => ({ bundle: loaded }) }),
        } satisfies ReintersectAppDispatchTarget;
      }

      const bundle = yield* bundleOf({ app, version });

      return {
        kind: "previewBundle",
        ...identity,
        ...bundle,
        previewId: version.id,
      } satisfies ReintersectAppDispatchTarget;
    });

    return {
      resolve: (context: AppDeliveryContext) =>
        targetOf(context).pipe(
          Effect.tap(Schema.validate(ReintersectAppDispatchTargetSchema)),
          Effect.map((target) => ({
            url: appRuntimeDispatchUrl(
              settings,
              target.kind === "published"
                ? { kind: "install", installId: target.installId }
                : { kind: "preview", previewId: target.previewId },
            ),
            target,
          })),
          Effect.tapError((error) =>
            Effect.logWarning("Hosted app route unavailable", {
              appId: context.app.id,
              versionId: context.version.id,
              reason: error._tag,
            }),
          ),
          Effect.mapError(() => new AppHostedRuntimeUnavailableError({ appId: context.app.id })),
          Effect.provideService(PrismaService, db),
          Effect.withSpan("appHostedRoutes.resolve", { attributes: { "app.id": context.app.id } }),
        ),
    };
  }),
);
