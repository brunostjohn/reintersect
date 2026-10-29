import type {
  CompleteHocuspocusProviderWebsocketConfiguration,
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
  onAuthenticatedParameters,
  onAuthenticationFailedParameters,
  onAwarenessChangeParameters,
  onAwarenessUpdateParameters,
  onCloseParameters,
  onDisconnectParameters,
  onMessageParameters,
  onOpenParameters,
  onOutgoingMessageParameters,
  onStatelessParameters,
  onStatusParameters,
  onSyncedParameters,
  onUnsyncedChangesParameters,
} from "@hocuspocus/provider";
import type { Snippet } from "svelte";
import type * as Y from "yjs";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export type SyncStatus = "synced" | "syncing";

export type AwarenessState<T extends object = Record<string, unknown>> = {
  readonly clientId: number;
} & T;

export interface HocuspocusProviderEvents {
  open: onOpenParameters;
  connect: undefined;
  close: onCloseParameters;
  disconnect: onDisconnectParameters;
  status: onStatusParameters;
  synced: onSyncedParameters;
  unsyncedChanges: onUnsyncedChangesParameters;
  message: onMessageParameters;
  outgoingMessage: onOutgoingMessageParameters;
  stateless: onStatelessParameters;
  authenticated: onAuthenticatedParameters;
  authenticationFailed: onAuthenticationFailedParameters;
  awarenessUpdate: onAwarenessUpdateParameters;
  awarenessChange: onAwarenessChangeParameters;
  destroy: undefined;
}

export type HocuspocusSocketOptions = Omit<
  Partial<CompleteHocuspocusProviderWebsocketConfiguration>,
  "providerMap" | "url"
>;

interface OwnedHocuspocusSocketProps {
  children: Snippet;
  options?: HocuspocusSocketOptions;
  url: string;
  websocketProvider?: never;
}

interface SuppliedHocuspocusSocketProps {
  children: Snippet;
  options?: never;
  url?: never;
  websocketProvider: HocuspocusProviderWebsocket;
}

export type HocuspocusSocketProps = OwnedHocuspocusSocketProps | SuppliedHocuspocusSocketProps;

export type HocuspocusToken = string | (() => string | Promise<string>);

export interface HocuspocusRoomProps {
  children: Snippet;
  document?: Y.Doc;
  flushDelay?: false | number;
  name: string;
  onAuthenticationFailed?: (data: onAuthenticationFailedParameters) => void;
  onStateless?: (data: onStatelessParameters) => void;
  onStatus?: (data: onStatusParameters) => void;
  onSynced?: (data: onSyncedParameters) => void;
  sessionAwareness?: boolean;
  token?: HocuspocusToken;
}

export interface HocuspocusSocketContextValue {
  readonly current: HocuspocusProviderWebsocket;
}

export interface HocuspocusRoomContextValue {
  readonly awareness: ReadonlyArray<AwarenessState<object>>;
  readonly connectionStatus: ConnectionStatus;
  readonly provider: HocuspocusProvider;
  readonly syncStatus: SyncStatus;
}
