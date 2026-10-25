import type { CallRoomView } from "$lib/components/calls/room/types";
import { hasRemoteDevice } from "$lib/components/calls/room/roomDevice";

export const isRecorderMode = (room: Pick<CallRoomView, "roomDevice" | "participants">) =>
  room.roomDevice && !hasRemoteDevice(room.participants);
