import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";
import { appAccessDigest, storedAppAccessGrants } from "./accessDigest";
import { appManifestHash } from "./manifestHash";

export const SYSTEM_APP_NAME = "Reintersect";

const SYSTEM_APP_SLUG = "reintersect";

const SYSTEM_APP_VERSION = 1;

const SYSTEM_APP_MANIFEST = {
  schemaVersion: 1,
  name: SYSTEM_APP_NAME,
  slug: SYSTEM_APP_SLUG,
  hosting: "self",
  scopes: [],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

export const systemAppIdOf = (organizationId: string) => `reintersect-system-${organizationId}`;

export const ensureSystemAppInstall = Effect.fn("apps.ensureSystemAppInstall")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const id = systemAppIdOf(organizationId);
  const publishedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.app.createMany({
    data: [{ id, slug: id, name: SYSTEM_APP_NAME, organizationId, clientId: id, system: true }],
    skipDuplicates: true,
  });
  yield* db.appVersion.createMany({
    data: [
      {
        id,
        appId: id,
        number: SYSTEM_APP_VERSION,
        manifest: SYSTEM_APP_MANIFEST,
        manifestHash: appManifestHash(SYSTEM_APP_MANIFEST),
        accessDigest: appAccessDigest(storedAppAccessGrants(SYSTEM_APP_MANIFEST)),
        status: "Published",
        createdVia: "Member",
        publishedAt,
      },
    ],
    skipDuplicates: true,
  });
  yield* db.appInstall.createMany({
    data: [{ id, appId: id, organizationId, kind: "Workspace", versionId: id, status: "Active" }],
    skipDuplicates: true,
  });

  return { id, appId: id, organizationId };
});
