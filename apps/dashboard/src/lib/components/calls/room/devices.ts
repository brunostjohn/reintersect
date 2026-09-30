import type { CallCapabilities, CallDeviceKind, CallDevices } from "$lib/components/calls/types";

export const DEVICE_KINDS: readonly CallDeviceKind[] = ["audioinput", "videoinput", "audiooutput"];

export const EMPTY_DEVICES: CallDevices = {
  audioinput: [],
  videoinput: [],
  audiooutput: [],
  active: { audioinput: null, videoinput: null, audiooutput: null },
};

type ActiveDeviceLookup = (kind: CallDeviceKind) => string | null;

export const listDevices = async (activeDevice: ActiveDeviceLookup): Promise<CallDevices> => {
  if (typeof navigator === "undefined" || navigator.mediaDevices === undefined) {
    return EMPTY_DEVICES;
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  const ofKind = (kind: CallDeviceKind) =>
    devices.filter((device) => device.kind === kind && device.deviceId !== "");

  return {
    audioinput: ofKind("audioinput"),
    videoinput: ofKind("videoinput"),
    audiooutput: ofKind("audiooutput"),
    active: {
      audioinput: activeDevice("audioinput"),
      videoinput: activeDevice("videoinput"),
      audiooutput: activeDevice("audiooutput"),
    },
  };
};

export const detectCapabilities = (noiseFilter: boolean): CallCapabilities => ({
  screenShare:
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function",
  speakerSelect:
    typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype,
  noiseFilter,
});

export const isPermissionError = (error: unknown) =>
  error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError");
