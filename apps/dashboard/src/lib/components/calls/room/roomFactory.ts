import type { KrispNoiseFilterProcessor } from "@livekit/krisp-noise-filter";
import type { AudioCaptureOptions, Room, TrackPublishDefaults } from "livekit-client";

export type RoomFactory = () => Promise<Room>;

export type NoiseFilterFactory = () => KrispNoiseFilterProcessor;

export type NoiseFilterLoader = () => Promise<NoiseFilterFactory | null>;

export const ROOM_DEVICE_CAPTURE: AudioCaptureOptions = {
  noiseSuppression: false,
  autoGainControl: false,
  echoCancellation: false,
};

const ROOM_DEVICE_PUBLISH: TrackPublishDefaults = {
  dtx: false,
  red: false,
  audioPreset: { maxBitrate: 64_000 },
};

export const createLiveKitRoom: RoomFactory = async () => {
  const { Room: LiveKitRoom } = await import("livekit-client");

  return new LiveKitRoom({ adaptiveStream: true, dynacast: true });
};

export const createRoomDeviceRoom: RoomFactory = async () => {
  const { Room: LiveKitRoom } = await import("livekit-client");

  return new LiveKitRoom({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: ROOM_DEVICE_CAPTURE,
    publishDefaults: ROOM_DEVICE_PUBLISH,
  });
};

export const loadKrispNoiseFilter: NoiseFilterLoader = async () => {
  const { isKrispNoiseFilterSupported, KrispNoiseFilter } = await import(
    "@livekit/krisp-noise-filter"
  );

  return isKrispNoiseFilterSupported() ? () => KrispNoiseFilter() : null;
};

export const noNoiseFilter: NoiseFilterLoader = () => Promise.resolve(null);
