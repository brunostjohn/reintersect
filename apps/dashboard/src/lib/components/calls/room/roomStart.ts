import type { PreparedMicrophone } from "./roomMicrophone";
import { Duration } from "effect";
import { prepareRoomMicrophone } from "./roomMicrophone";

export const ROOM_START_COMMIT_WAIT = Duration.seconds(5);

export const ROOM_START_CLAIM_WAIT = Duration.seconds(15);

export interface RoomStart {
  readonly committed: Promise<void>;
  readonly microphone: PreparedMicrophone;
}

interface UnclaimedRoomStart extends RoomStart {
  readonly expire: ReturnType<typeof setTimeout>;
}

interface BeginRoomStartOptions {
  readonly callId: string;
  readonly deviceId: string | null;
}

const unclaimed = new Map<string, UnclaimedRoomStart>();

const commits = new Map<string, () => void>();

const take = (callId: string) => {
  const start = unclaimed.get(callId);

  unclaimed.delete(callId);

  if (start !== undefined) clearTimeout(start.expire);

  return start;
};

export const commitRoomStart = (callId: string) => {
  commits.get(callId)?.();
  commits.delete(callId);
};

export const abandonRoomStart = (callId: string) => {
  take(callId)?.microphone.release();
  commitRoomStart(callId);
};

export const beginRoomStart = ({ callId, deviceId }: BeginRoomStartOptions) => {
  const gate = Promise.withResolvers<void>();
  const commitWait = setTimeout(
    () => commitRoomStart(callId),
    Duration.toMillis(ROOM_START_COMMIT_WAIT),
  );

  abandonRoomStart(callId);
  commits.set(callId, () => {
    clearTimeout(commitWait);
    gate.resolve();
  });
  unclaimed.set(callId, {
    committed: gate.promise,
    microphone: prepareRoomMicrophone(deviceId),
    expire: setTimeout(() => abandonRoomStart(callId), Duration.toMillis(ROOM_START_CLAIM_WAIT)),
  });
};

export const claimRoomStart = (callId: string): RoomStart | undefined => {
  const start = take(callId);

  return start === undefined
    ? undefined
    : { committed: start.committed, microphone: start.microphone };
};
