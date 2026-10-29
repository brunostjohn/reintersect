import { MessageType } from "@hocuspocus/provider";

const SYNC_STEP_TWO = 1;
const SYNC_STATUS_APPLIED = 1;

export interface RemoteAwarenessState {
  readonly clientId: number;
  readonly clock: number;
  readonly state: object;
}

const varUint = (value: number): ReadonlyArray<number> =>
  value < 128 ? [value] : [(value % 128) + 128, ...varUint(Math.floor(value / 128))];

const varBytes = (bytes: Uint8Array) => [...varUint(bytes.length), ...bytes];

const varString = (value: string) => varBytes(new TextEncoder().encode(value));

export const statelessMessage = (name: string, payload: string) =>
  Uint8Array.from([...varString(name), MessageType.Stateless, ...varString(payload)]);

export const syncStepTwoMessage = (name: string, update: Uint8Array) =>
  Uint8Array.from([...varString(name), MessageType.Sync, SYNC_STEP_TWO, ...varBytes(update)]);

export const syncAppliedMessage = (name: string) =>
  Uint8Array.from([...varString(name), MessageType.SyncStatus, SYNC_STATUS_APPLIED]);

export const awarenessMessage = (name: string, states: ReadonlyArray<RemoteAwarenessState>) => {
  const update = Uint8Array.from([
    ...varUint(states.length),
    ...states.flatMap(({ clientId, clock, state }) => [
      ...varUint(clientId),
      ...varUint(clock),
      ...varString(JSON.stringify(state)),
    ]),
  ]);

  return Uint8Array.from([...varString(name), MessageType.Awareness, ...varBytes(update)]);
};
