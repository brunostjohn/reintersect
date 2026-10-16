import type { Socket } from "@effect/platform";
import type { AppDevRelayDeliveryFrame, AppDevRelayResponseFrame } from "@reintersect/api/apps";
import type { Deferred, Effect, HashMap, Ref } from "effect";
import type { AppDevServerOfflineError } from "#services/apps/delivery/errors";
import type { AppDeliveryResponse } from "#services/apps/delivery/types";
import type {
  AppDevRelayBusMessage,
  AppDevRelayOutcome,
  AppDevRelayRegistryEntry,
} from "./schemas";

export interface AppDevRelayConnectionRef {
  readonly installId: string;
  readonly connectionId: string;
}

export interface AppDevRelayClaim extends AppDevRelayRegistryEntry {
  readonly installId: string;
}

export interface PublishAppDevRelayBusOptions {
  readonly replicaId: string;
  readonly message: AppDevRelayBusMessage;
}

export interface AppDevRelayExchange {
  readonly deliveryId: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export type AppDevRelaySend = (
  frame: AppDevRelayDeliveryFrame,
) => Effect.Effect<void, Socket.SocketError>;

export interface AttachAppDevRelayOptions extends AppDevRelayConnectionRef {
  readonly send: AppDevRelaySend;
}

export type AppDevRelayPendingReplies = HashMap.HashMap<
  string,
  Deferred.Deferred<AppDeliveryResponse, AppDevServerOfflineError>
>;

export type AppDevRelayWaitingReplies = HashMap.HashMap<
  string,
  Deferred.Deferred<AppDevRelayOutcome>
>;

export interface AppDevRelayLocalConnection extends AttachAppDevRelayOptions {
  readonly superseded: Deferred.Deferred<void>;
  readonly pending: Ref.Ref<AppDevRelayPendingReplies>;
}

export type AppDevRelayConnectionTable = Ref.Ref<
  HashMap.HashMap<string, AppDevRelayLocalConnection>
>;

export interface AppDevRelayConnection extends AppDevRelayConnectionRef {
  readonly superseded: Deferred.Deferred<void>;
  readonly refresh: Effect.Effect<boolean>;
  readonly resolve: (frame: AppDevRelayResponseFrame) => Effect.Effect<boolean>;
}
