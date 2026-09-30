import type { KrispNoiseFilterProcessor } from "@livekit/krisp-noise-filter";
import type { Room } from "livekit-client";

export type RoomFactory = () => Promise<Room>;

export type NoiseFilterFactory = () => KrispNoiseFilterProcessor;

export type NoiseFilterLoader = () => Promise<NoiseFilterFactory | null>;

export const createLiveKitRoom: RoomFactory = async () => {
  const { Room: LiveKitRoom } = await import("livekit-client");

  return new LiveKitRoom({ adaptiveStream: true, dynacast: true });
};

export const loadKrispNoiseFilter: NoiseFilterLoader = async () => {
  const { isKrispNoiseFilterSupported, KrispNoiseFilter } = await import(
    "@livekit/krisp-noise-filter"
  );

  return isKrispNoiseFilterSupported() ? () => KrispNoiseFilter() : null;
};
