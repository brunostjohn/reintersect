import type { ReintersectAppJsonObject } from "@reintersect/api/apps";
import type { ConsentContext } from "#apps/install/types";
import type { LoadedPublishRequest } from "./view";
import { Effect, Option } from "effect";
import { captureInstallConsent } from "#apps/install/analytics";
import { applyInstallConsent } from "#apps/install/consent";
import { loadInstallVersion } from "#apps/install/versions";
import { syncAppMcpConnector } from "#mcpConnectors/appConnectors";

interface InstallForWorkspaceOptions {
  readonly request: LoadedPublishRequest;
  readonly consent: ConsentContext;
  readonly config: ReintersectAppJsonObject;
}

export const installForWorkspace = Effect.fn("apps.publishRequests.install")(function* ({
  request,
  consent,
  config,
}: InstallForWorkspaceOptions) {
  const version = yield* loadInstallVersion({ appId: request.app.id, kind: "workspace" });
  const consented = yield* applyInstallConsent({
    app: request.app,
    kind: "workspace",
    organizationId: consent.current.org.id,
    memberId: consent.current.member.id,
    version,
    config: Option.some(config),
  });

  yield* syncAppMcpConnector({
    appId: request.app.id,
    organizationId: consent.current.org.id,
    memberId: Option.some(consent.current.member.id),
  });

  yield* captureInstallConsent({
    appId: request.app.id,
    kind: "workspace",
    version,
    sameWorkspace: true,
    consented,
  });
});
