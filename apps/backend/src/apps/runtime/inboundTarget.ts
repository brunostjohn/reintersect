import type { ReintersectAppInboundLookup } from "@reintersect/api/apps/runtime";
import {
  ReintersectAppInboundTargetSchema,
  reintersectAppScriptName,
} from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { StoredManifestEgressSchema } from "./schemas";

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
        select: { id: true, number: true, manifest: true },
      },
    },
  });

  return Option.fromNullable(app).pipe(
    Option.flatMap(({ id, versions }) =>
      Option.map(Array.head(versions), (version) => ({ appId: id, version })),
    ),
    Option.flatMap(({ appId, version }) =>
      Schema.decodeUnknownOption(StoredManifestEgressSchema)(version.manifest).pipe(
        Option.map(({ egressHosts }) => ({
          appId,
          versionId: version.id,
          script: reintersectAppScriptName({ appId, number: version.number }),
          egressHosts,
        })),
      ),
    ),
    Option.flatMap(Schema.validateOption(ReintersectAppInboundTargetSchema)),
  );
});
