import type { AppInstallStatus } from "@reintersect/database/generatedClient";
import type { AppInstallRequestPayload } from "./schemas";
import { isLiveAppInstall } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { assertInstallable, canApproveInstall, requireConsentContext } from "./access";
import { configuredInstallKeys } from "./config";
import { AppNotInstallableError } from "./errors";
import { validateInstallLink } from "./link";
import { findLiveInstall, INSTALL_STATUS_TO_WIRE } from "./lookup";
import { loadInstallVersion } from "./versions";
import { consentAccessOf, consentAppOf, loadVerifiedDomains } from "./view";

interface ExistingInstall {
  readonly id: string;
  readonly status: AppInstallStatus;
  readonly version: { readonly number: number };
}

const existingInstallView = (appId: string, install: ExistingInstall) =>
  isLiveAppInstall(install.status)
    ? Effect.succeed({
        installId: install.id,
        status: INSTALL_STATUS_TO_WIRE[install.status],
        versionNumber: install.version.number,
      })
    : Effect.fail(new AppNotInstallableError({ appId, reason: "suspended" }));

export const getAppInstallRequest = Effect.fn("apps.install.request")(function* (
  payload: typeof AppInstallRequestPayload.Type,
) {
  const consent = yield* requireConsentContext;

  const { kind } = payload;
  const app = yield* validateInstallLink(payload);

  yield* assertInstallable({ app, kind, consent });

  const version = yield* loadInstallVersion({
    appId: app.id,
    kind,
    memberId: consent.current.member.id,
  });
  const verifiedDomains = yield* loadVerifiedDomains(app.id);
  const live = yield* findLiveInstall({
    appId: app.id,
    organizationId: consent.current.org.id,
    kind,
    memberId: consent.current.member.id,
  });
  const existing = yield* Option.match(live, {
    onNone: () => Effect.succeed(null),
    onSome: (install) => existingInstallView(app.id, install),
  });
  const configuredKeys = yield* configuredInstallKeys(Option.map(live, ({ id }) => id));

  return {
    kind,
    app: consentAppOf(app, consent.current.org.id),
    version: { id: version.id, number: version.number, accessDigest: version.accessDigest },
    access: consentAccessOf({ manifest: version.manifest, verifiedDomains }),
    installConfig: version.manifest.installConfig ?? null,
    configuredKeys,
    existing,
    canApprove: canApproveInstall({ app, kind, consent }),
    devInstallAvailable: canApproveInstall({ app, kind: "dev", consent }),
    redirectOrigin: new URL(payload.redirectUri).origin,
  };
});
