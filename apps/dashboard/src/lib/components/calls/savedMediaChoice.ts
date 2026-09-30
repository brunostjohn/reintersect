import type { CallMediaChoice } from "$lib/components/calls/types";
import { Option, Schema } from "effect";
import { EMPTY_DEVICES } from "$lib/components/calls/room/devices";

const STORAGE_KEY = "reintersect.call.media";

const DeviceId = Schema.NullOr(Schema.String);

const SavedMediaChoice = Schema.parseJson(
  Schema.Struct({
    mic: Schema.Boolean,
    cam: Schema.Boolean,
    deviceIds: Schema.Struct({ audioinput: DeviceId, videoinput: DeviceId, audiooutput: DeviceId }),
  }),
);

const decodeSavedMediaChoice = Schema.decodeUnknownOption(SavedMediaChoice);

const encodeSavedMediaChoice = Schema.encodeSync(SavedMediaChoice);

const DEFAULT_CHOICE: CallMediaChoice = { mic: true, cam: true, deviceIds: EMPTY_DEVICES.active };

const readStorage = () => {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
};

export const loadMediaChoice = (): CallMediaChoice =>
  Option.getOrElse(decodeSavedMediaChoice(readStorage() ?? ""), () => DEFAULT_CHOICE);

export const saveMediaChoice = (choice: CallMediaChoice) => {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, encodeSavedMediaChoice(choice));
  } catch {
    return;
  }
};
