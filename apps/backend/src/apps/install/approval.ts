import type { ReintersectAppJsonObject } from "@reintersect/api/apps";
import type {
  AppInstallKindWire,
  ConsentContext,
  ConsentedInstall,
  InstallApproval,
  LinkedApp,
} from "./types";
import { Effect, Option } from "effect";
import { syncAppMcpConnector } from "#mcpConnectors/appConnectors";
import { assertInstallable, canApproveInstall } from "./access";
import { captureInstallConsent } from "./analytics";
import { mergeStoredInstallConfig } from "./config";
import { AppInstallNotPermittedError } from "./errors";
import { findLiveInstall } from "./lookup";
import { loadInstallVersion } from "./versions";

interface PrepareInstallApprovalOptions {
  readonly app: LinkedApp;
  readonly kind: AppInstallKindWire;
  readonly consent: ConsentContext;
  readonly config: ReintersectAppJsonObject;
}

interface SettleInstallApprovalOptions {
  readonly install: InstallApproval;
  readonly consented: ConsentedInstall;
}

export const prepareInstallApproval = Effect.fn("apps.install.prepareApproval")(function* ({
  app,
  kind,
  consent,
  config,
}: PrepareInstallApprovalOptions) {
  const organizationId = consent.current.org.id;
  const memberId = consent.current.member.id;

  yield* assertInstallable({ app, kind, consent });

  if (!canApproveInstall({ app, kind, consent })) {
    return yield* new AppInstallNotPermittedError({ kind });
  }

  const version = yield* loadInstallVersion({ appId: app.id, kind, memberId });
  const existing = yield* findLiveInstall({ appId: app.id, organizationId, kind, memberId });
  const merged = yield* mergeStoredInstallConfig({
    installId: Option.map(existing, ({ id }) => id),
    schema: version.manifest.installConfig,
    config,
  });

  return {
    app,
    kind,
    organizationId,
    memberId,
    version,
    config: Option.some(merged),
  } satisfies InstallApproval;
});

export const settleInstallApproval = Effect.fn("apps.install.settleApproval")(function* ({
  install,
  consented,
}: SettleInstallApprovalOptions) {
  const { app, kind, organizationId, memberId, version } = install;

  yield* captureInstallConsent({
    appId: app.id,
    kind,
    version,
    sameWorkspace: app.organizationId === organizationId,
    consented,
  });
  yield* Effect.when(
    syncAppMcpConnector({ appId: app.id, organizationId, memberId: Option.some(memberId) }),
    () => kind === "workspace",
  );
});
