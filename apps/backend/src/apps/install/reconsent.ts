import type { ApproveAppReconsentPayload } from "./schemas";
import type { ConsentContext } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";
import { syncAppMcpConnector } from "#mcpConnectors/appConnectors";
import { requireConsentContext } from "./access";
import { captureInstallConsent } from "./analytics";
import { configuredInstallKeys, mergeStoredInstallConfig } from "./config";
import { applyInstallConsent } from "./consent";
import {
  AppInstallNotFoundError,
  AppInstallNotPermittedError,
  AppReconsentNotRequiredError,
} from "./errors";
import { decodeStoredManifest, loadInstallVersion } from "./versions";
import { addedConsentAccess, consentAccessOf, consentAppOf, loadVerifiedDomains } from "./view";

interface LoadReconsentOptions {
  readonly installId: string;
  readonly consent: ConsentContext;
}

const RECONSENT_INSTALL_SELECT = {
  id: true,
  status: true,
  version: { select: { id: true, number: true, manifest: true } },
  app: {
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      iconAssetId: true,
      hosting: true,
      distribution: true,
      organizationId: true,
      ownerMemberId: true,
      organization: { select: { name: true } },
    },
  },
} as const;

const loadReconsentInstall = Effect.fn("apps.install.loadReconsent")(function* ({
  installId,
  consent,
}: LoadReconsentOptions) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall
    .findFirst({
      where: {
        id: installId,
        organizationId: consent.current.org.id,
        kind: "Workspace",
        status: { not: "Revoked" },
        app: { system: false },
      },
      select: RECONSENT_INSTALL_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the install")));

  if (install === null) return yield* new AppInstallNotFoundError({ installId });
  if (install.status !== "AwaitingReconsent") {
    return yield* new AppReconsentNotRequiredError({ installId });
  }

  const pending = yield* loadInstallVersion({ appId: install.app.id, kind: "workspace" });
  const current = yield* decodeStoredManifest(install.version.manifest);

  return { install, pending, current };
});

export const getAppReconsentRequest = Effect.fn("apps.install.reconsentRequest")(function* (
  installId: string,
) {
  const consent = yield* requireConsentContext;

  const { install, pending, current } = yield* loadReconsentInstall({ installId, consent });
  const verifiedDomains = yield* loadVerifiedDomains(install.app.id);
  const configuredKeys = yield* configuredInstallKeys(Option.some(installId));
  const access = consentAccessOf({ manifest: pending.manifest, verifiedDomains });

  return {
    installId,
    app: consentAppOf(install.app, consent.current.org.id),
    currentVersion: { id: install.version.id, number: install.version.number },
    version: { id: pending.id, number: pending.number, accessDigest: pending.accessDigest },
    access,
    added: addedConsentAccess(consentAccessOf({ manifest: current, verifiedDomains }), access),
    installConfig: pending.manifest.installConfig ?? null,
    configuredKeys,
    canApprove: consent.manager,
  };
});

export const approveAppReconsent = Effect.fn("apps.install.approveReconsent")(function* ({
  installId,
  config = {},
}: typeof ApproveAppReconsentPayload.Type) {
  const consent = yield* requireConsentContext;

  if (!consent.manager) return yield* new AppInstallNotPermittedError({ kind: "workspace" });

  const { install, pending } = yield* loadReconsentInstall({ installId, consent });
  const merged = yield* mergeStoredInstallConfig({
    installId: Option.some(installId),
    schema: pending.manifest.installConfig,
    config,
  });
  const consented = yield* applyInstallConsent({
    app: install.app,
    kind: "workspace",
    organizationId: consent.current.org.id,
    memberId: consent.current.member.id,
    version: pending,
    config: Option.some(merged),
  });

  yield* syncAppMcpConnector({
    appId: install.app.id,
    organizationId: consent.current.org.id,
    memberId: Option.some(consent.current.member.id),
  });
  yield* captureInstallConsent({
    appId: install.app.id,
    kind: "workspace",
    version: pending,
    sameWorkspace: install.app.organizationId === consent.current.org.id,
    consented,
  });

  return {
    installId,
    status: "active" as const,
    versionNumber: pending.number,
    scopes: pending.manifest.scopes,
  };
});
