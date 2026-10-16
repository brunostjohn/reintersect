import type { SwitchDevInstallVersionPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";
import { requireConsentContext } from "./access";
import { applyInstallConsent } from "./consent";
import { AppInstallNotFoundError, AppInstallVersionUnavailableError } from "./errors";
import { decodeStoredManifest } from "./versions";

export const switchDevInstallVersion = Effect.fn("apps.install.switchDevVersion")(function* ({
  installId,
  versionId,
}: typeof SwitchDevInstallVersionPayload.Type) {
  const db = yield* PrismaService;

  const consent = yield* requireConsentContext;
  const organizationId = consent.current.org.id;
  const memberId = consent.current.member.id;
  const install = yield* db.appInstall
    .findFirst({
      where: {
        id: installId,
        organizationId,
        kind: "DevMember",
        memberId,
        status: { not: "Revoked" },
      },
      select: { app: { select: { id: true, name: true } } },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the install")));

  if (install === null) return yield* new AppInstallNotFoundError({ installId });

  const stored = yield* db.appVersion
    .findFirst({
      where: { id: versionId, appId: install.app.id, status: { in: ["Preview", "Published"] } },
      select: { id: true, number: true, accessDigest: true, manifest: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the app version")));

  if (stored === null) return yield* new AppInstallVersionUnavailableError({ versionId });

  const manifest = yield* decodeStoredManifest(stored.manifest);

  const switched = yield* applyInstallConsent({
    app: install.app,
    kind: "dev",
    organizationId,
    memberId,
    version: { ...stored, manifest },
    config: Option.none(),
  });

  return {
    installId: switched.installId,
    status: "active" as const,
    versionNumber: stored.number,
    scopes: manifest.scopes,
  };
});
