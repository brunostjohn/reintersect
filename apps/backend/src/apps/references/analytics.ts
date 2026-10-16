import type { AppInstallKind } from "@reintersect/database/generatedClient";
import type { IntegrationReferenceAccess } from "@reintersect/effect/schema";
import type { CurrentAuthLike } from "@reintersect/effect/services";
import type { IntegrationReferenceResolveSource } from "./schemas";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";

export interface CaptureIntegrationReferenceResolvedOptions {
  readonly auth: CurrentAuthLike;
  readonly appId: string;
  readonly kind: string;
  readonly access: IntegrationReferenceAccess;
  readonly hasBlock: boolean;
  readonly installKind: AppInstallKind;
  readonly source: IntegrationReferenceResolveSource;
}

export const captureIntegrationReferenceResolved = Effect.fn("appReferences.captureResolved")(
  function* ({
    auth,
    appId,
    kind,
    access,
    hasBlock,
    installKind,
    source,
  }: CaptureIntegrationReferenceResolvedOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics.sessionFromAuth(auth).capture("integration_reference_resolved", {
      app_id: appId,
      reference_kind: kind,
      access,
      has_block: hasBlock,
      install_kind: installKind === "DevMember" ? "dev" : "workspace",
      source,
    });
  },
);
