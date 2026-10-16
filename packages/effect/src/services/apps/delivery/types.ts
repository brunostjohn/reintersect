import type { ReintersectAppInvocationDeferralSchema } from "@reintersect/api/apps";
import type { ReintersectAppDispatchTarget } from "@reintersect/api/apps/runtime";
import type {
  AppHosting,
  AppInstallKind,
  AppInstallStatus,
  AppVersionStatus,
} from "@reintersect/database/generatedClient";
import type { Duration, Effect, Option } from "effect";
import type { AppWebhookDeliveryClass } from "#services/apps/signing/types";
import type {
  AppDeliveryTimeoutError,
  AppDevServerOfflineError,
  AppHostedRuntimeUnavailableError,
} from "./errors";
import type { AppLifecycleEvent } from "./schemas";

export interface AppDeliveryApp {
  readonly id: string;
  readonly slug: string;
  readonly hosting: AppHosting;
  readonly endpointUrl: string | null;
  readonly archivedAt: Date | null;
  readonly ownerMemberId: string | null;
}

export interface AppDeliveryInstall {
  readonly id: string;
  readonly organizationId: string;
  readonly kind: AppInstallKind;
  readonly status: AppInstallStatus;
  readonly scopes: ReadonlyArray<string>;
  readonly deliveryDisabledAt: Date | null;
}

export interface AppDeliveryVersion {
  readonly id: string;
  readonly number: number;
  readonly status: AppVersionStatus;
  readonly bundleSha: string | null;
  readonly compatDate: string | null;
}

export interface AppDeliveryContext {
  readonly app: AppDeliveryApp;
  readonly install: AppDeliveryInstall;
  readonly version: AppDeliveryVersion;
}

export interface AppDeliveryActor {
  readonly memberId: string;
  readonly name: string;
  readonly timeZone: string | null;
}

export interface AppDeliveryBodyOptions {
  readonly context: AppDeliveryContext;
  readonly deliveryId: string;
  readonly type: string;
  readonly data: unknown;
  readonly occurredAt: Date;
  readonly actor: Option.Option<AppDeliveryActor>;
}

export interface SendAppDeliveryOptions {
  readonly context: AppDeliveryContext;
  readonly deliveryId: string;
  readonly deliveryClass: AppWebhookDeliveryClass;
  readonly body: string;
  readonly timeout: Duration.Duration;
}

export interface AppDeliveryResponse {
  readonly status: number;
  readonly body: string;
}

export interface AppDevRelayRequest {
  readonly installId: string;
  readonly deliveryId: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly timeout: Duration.Duration;
}

export interface AppDevRelayService {
  readonly deliver: (
    request: AppDevRelayRequest,
  ) => Effect.Effect<AppDeliveryResponse, AppDevServerOfflineError | AppDeliveryTimeoutError>;
}

export type AppDispatchTarget = ReintersectAppDispatchTarget;

export interface AppHostedRoute {
  readonly url: string;
  readonly target: AppDispatchTarget;
}

export interface AppHostedRoutesService {
  readonly resolve: (
    context: AppDeliveryContext,
  ) => Effect.Effect<AppHostedRoute, AppHostedRuntimeUnavailableError>;
}

export interface AppInteractiveCallOptions<Data> {
  readonly installId: string;
  readonly actorMemberId?: string;
  readonly data: Data;
}

export interface AppInteractiveCompleted<Result> {
  readonly _tag: "Completed";
  readonly deliveryId: string;
  readonly result: Result;
}

export interface AppInteractiveDeferred {
  readonly _tag: "Deferred";
  readonly deliveryId: string;
}

export interface AppInvocationDeferred extends AppInteractiveDeferred {
  readonly visibility: (typeof ReintersectAppInvocationDeferralSchema.Type)["visibility"];
  readonly streaming: boolean;
}

export interface EnqueueAppLifecycleOptions {
  readonly installId: string;
  readonly event: AppLifecycleEvent;
}

export interface AppLifecycleDeliveryRow {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
  readonly createdAt: Date;
}

export interface DeliverAppLifecycleOptions {
  readonly context: AppDeliveryContext;
  readonly delivery: AppLifecycleDeliveryRow;
}
