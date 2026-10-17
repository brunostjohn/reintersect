import type { ApproveAppInstallPayload, DenyAppInstallPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Redacted } from "effect";
import { dbFailure } from "#apps/registry/access";
import { requireConsentContext } from "./access";
import { captureAppInstallDenied } from "./analytics";
import { prepareInstallApproval, settleInstallApproval } from "./approval";
import { issueAuthorizationCode } from "./authorizationCode";
import { applyInstallConsent } from "./consent";
import { loadLinkedApp, redirectUrlWith, stateParam, validateInstallLink } from "./link";

export const approveAppInstall = Effect.fn("apps.install.approve")(function* (
  payload: typeof ApproveAppInstallPayload.Type,
) {
  const db = yield* PrismaService;

  const consent = yield* requireConsentContext;

  const app = yield* validateInstallLink(payload);
  const install = yield* prepareInstallApproval({
    app,
    kind: payload.kind,
    consent,
    config: payload.config,
  });
  const approved = yield* db.$transaction(
    Effect.gen(function* () {
      const consented = yield* applyInstallConsent(install);
      const code = yield* issueAuthorizationCode({
        appId: app.id,
        organizationId: install.organizationId,
        memberId: install.memberId,
        installId: consented.installId,
        redirectUri: payload.redirectUri,
        codeChallenge: payload.codeChallenge,
      }).pipe(Effect.mapError(dbFailure("Failed to issue the authorization code")));

      return { ...consented, code };
    }),
  );

  yield* settleInstallApproval({ install, consented: approved });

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
