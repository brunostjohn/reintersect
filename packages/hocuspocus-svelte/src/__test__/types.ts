import type {
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
  onStatelessParameters,
} from "@hocuspocus/provider";
import type * as Y from "yjs";
import type {
  AwarenessState,
  ConnectionStatus,
  HocuspocusSocketOptions,
  HocuspocusToken,
  SyncStatus,
} from "#types.ts";

export interface Reading<T> {
  readonly current: T;
}

export interface TestPresence {
  readonly user?: { readonly name: string };
}

export interface RoomProbe {
  readonly awareness: Reading<ReadonlyArray<AwarenessState<TestPresence>>>;
  readonly connection: Reading<ConnectionStatus>;
  readonly provider: Reading<HocuspocusProvider>;
  readonly sync: Reading<SyncStatus>;
}

export interface HarnessRoom {
  document?: Y.Doc;
  name: string;
  onEvent?: (payload: string) => void;
  onProbe: (probe: RoomProbe) => void;
  onStateless?: (data: onStatelessParameters) => void;
  token?: HocuspocusToken;
}

interface OwnedHarnessSocket {
  options: HocuspocusSocketOptions;
  url: string;
}

interface SuppliedHarnessSocket {
  websocketProvider: HocuspocusProviderWebsocket;
}

export type HarnessSocket = OwnedHarnessSocket | SuppliedHarnessSocket;

export interface CollabHarnessProps {
  rooms: Array<HarnessRoom>;
  socket: HarnessSocket;
}
