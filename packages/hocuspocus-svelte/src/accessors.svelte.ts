import type { AwarenessState, HocuspocusProviderEvents } from "./types";
import { untrack } from "svelte";
import { getHocuspocusRoomContext } from "./context";

export const useHocuspocusProvider = () => {
  const room = getHocuspocusRoomContext();

  return {
    get current() {
      return room.provider;
    },
  };
};

export const useConnectionStatus = () => {
  const room = getHocuspocusRoomContext();

  return {
    get current() {
      return room.connectionStatus;
    },
  };
};

export const useSyncStatus = () => {
  const room = getHocuspocusRoomContext();

  return {
    get current() {
      return room.syncStatus;
    },
  };
};

export const useAwareness = <T extends object = Record<string, unknown>>() => {
  const room = getHocuspocusRoomContext();

  return {
    get current() {
      return room.awareness as ReadonlyArray<AwarenessState<T>>;
    },
  };
};

export const useHocuspocusEvent = <E extends keyof HocuspocusProviderEvents>(
  event: E,
  handler: (data: HocuspocusProviderEvents[E]) => void,
) => {
  const room = getHocuspocusRoomContext();

  $effect.pre(() => {
    const { provider } = room;
    const listener = (data: HocuspocusProviderEvents[E]) => untrack(() => handler(data));

    provider.on(event, listener);

    return () => provider.off(event, listener);
  });
};
