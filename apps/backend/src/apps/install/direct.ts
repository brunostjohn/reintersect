import type { AppDirectInstallRequestPayload, ApproveAppDirectInstallPayload } from "./schemas";
import { Effect } from "effect";
import { requireConsentContext } from "./access";
import { prepareInstallApproval, settleInstallApproval } from "./approval";
import { applyInstallConsent } from "./consent";
import { AppNotInstallableError } from "./errors";
import { loadAppToInstall } from "./link";
import { installRequestView } from "./request";

interface OwnWorkspaceOptions {
  readonly app: { readonly id: string; readonly organizationId: string };
  readonly orgId: string;
}

const requireOwnWorkspace = ({ app, orgId }: OwnWorkspaceOptions) =>
  Effect.when(
    Effect.fail(new AppNotInstallableError({ appId: app.id, reason: "link-only" })),
    () => app.organizationId !== orgId,
  );

export const getAppDirectInstallRequest = Effect.fn("apps.install.directRequest")(function* ({
  appId,
  kind,
}: typeof AppDirectInstallRequestPayload.Type) {
  const consent = yield* requireConsentContext;

  const app = yield* loadAppToInstall(appId);

  yield* requireOwnWorkspace({ app, orgId: consent.current.org.id });

  return yield* installRequestView({ app, kind, consent });
});

export const approveAppDirectInstall = Effect.fn("apps.install.approveDirect")(function* ({
  appId,
  kind,
  config,
}: typeof ApproveAppDirectInstallPayload.Type) {
  const consent = yield* requireConsentContext;

  const app = yield* loadAppToInstall(appId);

  yield* requireOwnWorkspace({ app, orgId: consent.current.org.id });

  const install = yield* prepareInstallApproval({ app, kind, consent, config });
  const consented = yield* applyInstallConsent(install);

  yield* settleInstallApproval({ install, consented });

  return {
    installId: consented.installId,
    status: "active" as const,
    versionNumber: install.version.number,
    scopes: install.version.manifest.scopes,
  };
});
