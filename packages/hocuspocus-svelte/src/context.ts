import type { HocuspocusRoomContextValue, HocuspocusSocketContextValue } from "./types";
import { getContext, setContext } from "svelte";

export const HOCUSPOCUS_SOCKET_CONTEXT_KEY = Symbol.for("hocuspocus-socket");
export const HOCUSPOCUS_ROOM_CONTEXT_KEY = Symbol.for("hocuspocus-room");

export const setHocuspocusSocketContext = (socket: HocuspocusSocketContextValue) =>
  setContext(HOCUSPOCUS_SOCKET_CONTEXT_KEY, socket);

export const getHocuspocusSocketContext = () => {
  const socket = getContext<HocuspocusSocketContextValue | undefined>(
    HOCUSPOCUS_SOCKET_CONTEXT_KEY,
  );

  if (!socket) throw new Error("HocuspocusRoom must be rendered inside a HocuspocusSocket.");

  return socket;
};

export const setHocuspocusRoomContext = (room: HocuspocusRoomContextValue) =>
  setContext(HOCUSPOCUS_ROOM_CONTEXT_KEY, room);

export const getHocuspocusRoomContext = () => {
  const room = getContext<HocuspocusRoomContextValue | undefined>(HOCUSPOCUS_ROOM_CONTEXT_KEY);

  if (!room) throw new Error("Hocuspocus accessors must be called inside a HocuspocusRoom.");

  return room;
};
