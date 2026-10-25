import type { CallTrackMode, CallVoiceTrackWire } from "@reintersect/effect/schema/callLive";
import type { RegisterDeviceOptions, TrackModes } from "./voiceTypes";
import {
  Array,
  Effect,
  Equivalence,
  HashMap,
  Option,
  Order,
  pipe,
  Stream,
  SubscriptionRef,
} from "effect";

export interface TrackModeSignals {
  readonly roomDevice: boolean;
  readonly secondVoice: boolean;
}

export interface DeviceTrack extends TrackModeSignals {
  readonly mode: CallTrackMode;
  readonly activeTracks: number;
}

export const modeFor = ({ roomDevice, secondVoice }: TrackModeSignals) =>
  roomDevice || secondVoice ? "multi" : "single";

export const nextMode = (current: CallTrackMode, signals: TrackModeSignals): CallTrackMode =>
  current === "multi" ? "multi" : modeFor(signals);

const NEW_DEVICE: DeviceTrack = {
  roomDevice: false,
  secondVoice: false,
  mode: "single",
  activeTracks: 0,
};

const withSignals = (device: DeviceTrack, signals: Partial<TrackModeSignals>) => {
  const merged = { ...device, ...signals };

  return { ...merged, mode: nextMode(device.mode, merged) };
};

const sameTracks = Array.getEquivalence(
  Equivalence.struct({
    deviceIdentity: Equivalence.string,
    mode: Equivalence.strict<CallTrackMode>(),
  }),
);

const byIdentity = Order.mapInput(
  Order.string,
  ({ deviceIdentity }: CallVoiceTrackWire) => deviceIdentity,
);

const publishedTracks = (devices: HashMap.HashMap<string, DeviceTrack>) =>
  pipe(
    Array.fromIterable(devices),
    Array.filter(([, device]) => device.activeTracks > 0),
    Array.map(([deviceIdentity, { mode }]): CallVoiceTrackWire => ({ deviceIdentity, mode })),
    Array.sort(byIdentity),
  );

export const makeTrackModes = Effect.gen(function* () {
  const devices = yield* SubscriptionRef.make(HashMap.empty<string, DeviceTrack>());

  const change = (identity: string, update: (device: DeviceTrack) => DeviceTrack) =>
    SubscriptionRef.update(devices, (current) =>
      HashMap.set(
        current,
        identity,
        update(Option.getOrElse(HashMap.get(current, identity), () => NEW_DEVICE)),
      ),
    );

  const modeOf = (identity: string) =>
    Effect.map(SubscriptionRef.get(devices), (current) =>
      Option.match(HashMap.get(current, identity), {
        onNone: () => "single" as const,
        onSome: ({ mode }) => mode,
      }),
    );

  const modes: TrackModes = {
    register: ({ deviceIdentity, roomDevice }: RegisterDeviceOptions) =>
      change(deviceIdentity, (device) => ({
        ...withSignals(device, { roomDevice: device.roomDevice || roomDevice }),
        activeTracks: device.activeTracks + 1,
      })),
    secondVoice: (deviceIdentity) =>
      change(deviceIdentity, (device) => withSignals(device, { secondVoice: true })),
    leave: (deviceIdentity) =>
      change(deviceIdentity, (device) => ({
        ...device,
        activeTracks: Math.max(0, device.activeTracks - 1),
      })),
    isMulti: (deviceIdentity) => Effect.map(modeOf(deviceIdentity), (mode) => mode === "multi"),
    becameMulti: (deviceIdentity) =>
      devices.changes.pipe(
        Stream.filter((current) =>
          Option.exists(HashMap.get(current, deviceIdentity), ({ mode }) => mode === "multi"),
        ),
        Stream.take(1),
        Stream.runDrain,
      ),
    snapshot: Effect.map(SubscriptionRef.get(devices), publishedTracks),
    changes: devices.changes.pipe(Stream.map(publishedTracks), Stream.changesWith(sameTracks)),
  };

  return modes;
});
