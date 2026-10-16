import type { ApproveAppInstallPayload, DenyAppInstallPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option, Redacted } from "effect";
import { dbFailure } from "#apps/registry/access";
import { syncAppMcpConnector } from "#mcpConnectors/appConnectors";
import { assertInstallable, canApproveInstall, requireConsentContext } from "./access";
import { captureAppInstallDenied, captureInstallConsent } from "./analytics";
import { issueAuthorizationCode } from "./authorizationCode";
import { mergeStoredInstallConfig } from "./config";
import { applyInstallConsent } from "./consent";
import { AppInstallNotPermittedError } from "./errors";
import { loadLinkedApp, redirectUrlWith, stateParam, validateInstallLink } from "./link";
import { findLiveInstall } from "./lookup";
import { loadInstallVersion } from "./versions";

export const approveAppInstall = Effect.fn("apps.install.approve")(function* (
  payload: typeof ApproveAppInstallPayload.Type,
) {
  const db = yield* PrismaService;

  const consent = yield* requireConsentContext;

  const { kind } = payload;
  const organizationId = consent.current.org.id;
  const memberId = consent.current.member.id;
  const app = yield* validateInstallLink(payload);

  yield* assertInstallable({ app, kind, consent });

  if (!canApproveInstall({ app, kind, consent })) {
    return yield* new AppInstallNotPermittedError({ kind });
  }

  const version = yield* loadInstallVersion({ appId: app.id, kind, memberId });
  const existing = yield* findLiveInstall({ appId: app.id, organizationId, kind, memberId });
  const config = yield* mergeStoredInstallConfig({
    installId: Option.map(existing, ({ id }) => id),
    schema: version.manifest.installConfig,
    config: payload.config,
  });
  const approved = yield* db.$transaction(
    Effect.gen(function* () {
      const consented = yield* applyInstallConsent({
        app,
        kind,
        organizationId,
        memberId,
        version,
        config: Option.some(config),
      });
      const code = yield* issueAuthorizationCode({
        appId: app.id,
        organizationId,
        memberId,
        installId: consented.installId,
        redirectUri: payload.redirectUri,
        codeChallenge: payload.codeChallenge,
      }).pipe(Effect.mapError(dbFailure("Failed to issue the authorization code")));

      return { ...consented, code };
    }),
  );

  yield* captureInstallConsent({
    appId: app.id,
    kind,
    version,
    sameWorkspace: app.organizationId === organizationId,
    consented: approved,
  });

  yield* Effect.when(
    syncAppMcpConnector({ appId: app.id, organizationId, memberId: Option.some(memberId) }),
    () => kind === "workspace",
  );

  return {
    installId: approved.installId,
    redirectUrl: redirectUrlWith(payload.redirectUri, [
      ["code", Redacted.value(approved.code)],
      ...stateParam(payload.state),
    ]),
  };
});

export const denyAppInstall = Effect.fn("apps.install.deny")(function* (
  payload: typeof DenyAppInstallPayload.Type,
) {
  const consent = yield* requireConsentContext;
  const app = yield* loadLinkedApp(payload);
  const redirectUrl = redirectUrlWith(payload.redirectUri, [
    ["error", "access_denied"],
    ...stateParam(payload.state),
  ]);

  yield* captureAppInstallDenied({
    appId: app.id,
    sameWorkspace: app.organizationId === consent.current.org.id,
    workspaceAdmin: consent.manager,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not capture the app install denial",
      context: { appId: app.id },
    }),
  );

  return { redirectUrl };
});
