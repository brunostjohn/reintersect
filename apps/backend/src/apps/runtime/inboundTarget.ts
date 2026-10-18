import type { ReintersectAppInboundLookup } from "@reintersect/api/apps/runtime";
import {
  ReintersectAppInboundTargetSchema,
  reintersectAppScriptName,
  reintersectAppSocketEgresses,
} from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import { appRuntimeEnvDigest, loadAppRuntimeEnvSource } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { StoredManifestEgressSchema } from "./schemas";

interface InboundBundleOptions {
  readonly appId: string;
  readonly bundleSha: string | null;
  readonly compatDate: string | null;
}

const inboundBundle = Effect.fn("appRuntime.inboundBundle")(function* ({
  appId,
  bundleSha,
  compatDate,
}: InboundBundleOptions) {
  const source = yield* loadAppRuntimeEnvSource({ appId, environment: "Production" });

  return Option.all({
    bundleSha: Option.fromNullable(bundleSha),
    compatibilityDate: Option.fromNullable(compatDate),
  }).pipe(Option.map((bundle) => ({ ...bundle, envDigest: appRuntimeEnvDigest(source) })));
});

export const resolveInboundTarget = Effect.fn("appRuntime.inboundTarget")(function* (
  lookup: ReintersectAppInboundLookup,
) {
  const db = yield* PrismaService;

  const app = yield* db.app.findFirst({
    where: {
      ...("slug" in lookup ? { slug: lookup.slug } : { id: lookup.appId }),
      hosting: "Hosted",
      archivedAt: null,
    },
    select: {
      id: true,
      versions: {
        where: { status: "Published", bundleSha: { not: null } },
        orderBy: { number: "desc" },
        take: 1,
        select: { id: true, number: true, manifest: true, bundleSha: true, compatDate: true },
      },
    },
  });

  const found = Option.fromNullable(app).pipe(
    Option.flatMap(({ id, versions }) =>
      Option.map(Array.head(versions), (version) => ({ appId: id, version })),
    ),
    Option.flatMap(({ appId, version }) =>
      Option.map(
        Schema.decodeUnknownOption(StoredManifestEgressSchema)(version.manifest),
        ({ egressHosts }) => ({ appId, version, egressHosts }),
      ),
    ),
  );

  if (Option.isNone(found)) return Option.none();

  const latest = found.value;
  const bundle = yield* Effect.when(
    inboundBundle({
      appId: latest.appId,
      bundleSha: latest.version.bundleSha,
      compatDate: latest.version.compatDate,
    }),
    () => reintersectAppSocketEgresses(latest.egressHosts).length > 0,
  ).pipe(Effect.map(Option.flatten));

  return Schema.validateOption(ReintersectAppInboundTargetSchema)({
    appId: latest.appId,
    versionId: latest.version.id,
    script: reintersectAppScriptName({ appId: latest.appId, number: latest.version.number }),
    egressHosts: latest.egressHosts,
    ...Option.match(bundle, { onNone: () => ({}), onSome: (loaded) => ({ bundle: loaded }) }),
  });
});
