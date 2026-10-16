import type { Prisma } from "@reintersect/database/generatedClient";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { dbFailure } from "#apps/registry/access";
import { AppNotInstallableError } from "./errors";

type LoadInstallVersionOptions =
  | { readonly appId: string; readonly kind: "workspace" }
  | { readonly appId: string; readonly kind: "dev"; readonly memberId: string };

const installableVersionWhere = (
  options: LoadInstallVersionOptions,
): Prisma.AppVersionWhereInput =>
  options.kind === "workspace"
    ? { appId: options.appId, status: "Published" }
    : {
        appId: options.appId,
        OR: [{ status: "Published" }, { status: "Preview", createdByMemberId: options.memberId }],
      };

export const decodeStoredManifest = (manifest: unknown) =>
  Schema.decodeUnknown(ReintersectAppManifestSchema)(manifest).pipe(Effect.orDie);

export const loadInstallVersion = Effect.fn("apps.install.loadVersion")(function* (
  options: LoadInstallVersionOptions,
) {
  const db = yield* PrismaService;

  const version = yield* db.appVersion
    .findFirst({
      where: installableVersionWhere(options),
      orderBy: { number: "desc" },
      select: { id: true, number: true, accessDigest: true, manifest: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the app version")),
      Effect.map(Option.fromNullable),
    );

  if (Option.isNone(version)) {
    return yield* new AppNotInstallableError({ appId: options.appId, reason: "unpublished" });
  }

  const { id, number, accessDigest } = version.value;
  const manifest = yield* decodeStoredManifest(version.value.manifest);

  return { id, number, accessDigest, manifest };
});
