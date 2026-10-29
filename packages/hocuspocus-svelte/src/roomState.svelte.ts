import type {
  HocuspocusProvider,
  onAwarenessChangeParameters,
  onStatusParameters,
  onSyncedParameters,
  onUnsyncedChangesParameters,
} from "@hocuspocus/provider";
import type {
  AwarenessState,
  ConnectionStatus,
  HocuspocusRoomContextValue,
  SyncStatus,
} from "./types";
import { WebSocketStatus } from "@hocuspocus/provider";

const CONNECTION_STATUS = {
  [WebSocketStatus.Connecting]: "connecting",
  [WebSocketStatus.Connected]: "connected",
  [WebSocketStatus.Disconnected]: "disconnected",
} as const satisfies Record<WebSocketStatus, ConnectionStatus>;

interface RoomStateOptions {
  readonly provider: () => HocuspocusProvider;
}

const readAwareness = (provider: HocuspocusProvider) =>
  Array.from(provider.awareness?.getStates() ?? [], ([clientId, state]) => ({
    clientId,
    ...state,
  }));

export class RoomState implements HocuspocusRoomContextValue {
  readonly #provider: HocuspocusProvider;
  #connectionStatus: ConnectionStatus;
  #synced: boolean;
  #unsyncedChanges: number;
  #awareness: ReadonlyArray<AwarenessState<object>>;
  readonly #syncStatus: SyncStatus;

  constructor({ provider }: RoomStateOptions) {
    this.#provider = $derived(provider());
    this.#connectionStatus = $derived(
      CONNECTION_STATUS[this.#provider.configuration.websocketProvider.status],
    );
    this.#synced = $derived(this.#provider.synced);
    this.#unsyncedChanges = $derived(this.#provider.unsyncedChanges);
    this.#awareness = $derived(readAwareness(this.#provider));
    this.#syncStatus = $derived(this.#synced && this.#unsyncedChanges === 0 ? "synced" : "syncing");

    $effect.pre(() => this.#observe(this.#provider));
  }

  get provider() {
    return this.#provider;
  }

  get connectionStatus() {
    return this.#connectionStatus;
  }

  get syncStatus() {
    return this.#syncStatus;
  }

  get awareness() {
    return this.#awareness;
  }

  #observe(provider: HocuspocusProvider) {
    const onAwarenessChange = ({ states }: onAwarenessChangeParameters) => {
      this.#awareness = states;
    };
    const onClose = () => {
      this.#synced = provider.synced;
    };
    const onStatus = ({ status }: onStatusParameters) => {
      this.#connectionStatus = CONNECTION_STATUS[status];
    };
    const onSynced = ({ state }: onSyncedParameters) => {
      this.#synced = state;
    };
    const onUnsyncedChanges = ({ number }: onUnsyncedChangesParameters) => {
      this.#unsyncedChanges = number;
    };

    provider.on("awarenessChange", onAwarenessChange);
    provider.on("close", onClose);
    provider.on("status", onStatus);
    provider.on("synced", onSynced);
    provider.on("unsyncedChanges", onUnsyncedChanges);

    return () => {
      provider.off("awarenessChange", onAwarenessChange);
      provider.off("close", onClose);
      provider.off("status", onStatus);
      provider.off("synced", onSynced);
      provider.off("unsyncedChanges", onUnsyncedChanges);
    };
  }
}
