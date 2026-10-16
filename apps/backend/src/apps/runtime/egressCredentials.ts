import type { ReintersectAppEgressCredentialsRequest } from "@reintersect/api/apps/runtime";
import { REINTERSECT_APP_RUNTIME_CREDENTIAL_TTL_SECONDS } from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import { AppTokenIssuer } from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

const API_HOST = new URL(backendUrl).hostname.toLowerCase();

const NO_CREDENTIALS = { headers: {}, ttlSeconds: REINTERSECT_APP_RUNTIME_CREDENTIAL_TTL_SECONDS };

const WITHHELD_CREDENTIALS = { headers: {}, ttlSeconds: 0 };

export const issueEgressCredentials = Effect.fn("appRuntime.egressCredentials")(function* ({
  installId,
  appId,
  versionId,
  host,
  requestedInstallId,
}: ReintersectAppEgressCredentialsRequest) {
  const db = yield* PrismaService;
  const issuer = yield* AppTokenIssuer;

  const version = yield* db.appVersion.findFirst({
    where: { id: versionId, appId, app: { hosting: "Hosted", archivedAt: null } },
    select: { status: true },
  });

  if (version === null) return Option.none();

  const effectiveInstallId = requestedInstallId ?? installId;

  if (effectiveInstallId === null || host !== API_HOST) return Option.some(NO_CREDENTIALS);

  const install = yield* db.appInstall.findUnique({
    where: { id: effectiveInstallId },
    select: {
      appId: true,
      organizationId: true,
      scopes: true,
      status: true,
      kind: true,
      versionId: true,
    },
  });

  if (install === null || install.appId !== appId) {
    return requestedInstallId === undefined ? Option.none() : Option.some(WITHHELD_CREDENTIALS);
  }

  const runsCallingVersion =
    install.versionId === versionId &&
    (version.status !== "Preview" || install.kind === "DevMember");

  if (install.status !== "Active" || !runsCallingVersion) return Option.some(WITHHELD_CREDENTIALS);

  const { token } = yield* issuer.issueInstallToken({
    installId: effectiveInstallId,
    appId,
    workspaceId: install.organizationId,
    scopes: install.scopes,
  });

  return Option.some({
    headers: { authorization: `Bearer ${token}` },
    ttlSeconds: REINTERSECT_APP_RUNTIME_CREDENTIAL_TTL_SECONDS,
  });
});
