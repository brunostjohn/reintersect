import type { LocalAudioTrack, Room, Track } from "livekit-client";
import type { PreconnectApi, PreconnectRecording } from "./types";
import { ROOM_DEVICE_CAPTURE } from "./roomFactory";
import { deliverPreconnect, markPreconnect, startPreconnectRecording } from "./roomPreconnect";

export interface PreparedMicrophone {
  readonly publish: (room: Room) => Promise<boolean>;
  readonly mark: (preconnect: PreconnectApi | undefined) => Promise<void>;
  readonly release: () => void;
}

interface CapturedMicrophone {
  readonly track: LocalAudioTrack;
  readonly source: Track.Source;
  readonly recording: PreconnectRecording;
}

export const prepareRoomMicrophone = (deviceId: string | null): PreparedMicrophone => {
  const state = { claimed: false };
  const marked = Promise.withResolvers<PreconnectApi | undefined>();
  const captured: Promise<CapturedMicrophone | null> = import("livekit-client")
    .then(async ({ createLocalAudioTrack, Track: LiveKitTrack }) => {
      const track = await createLocalAudioTrack({
        ...ROOM_DEVICE_CAPTURE,
        deviceId: deviceId ?? undefined,
      });

      return {
        track,
        source: LiveKitTrack.Source.Microphone,
        recording: startPreconnectRecording(track.mediaStreamTrack),
      };
    })
    .catch(() => null);

  const mark = async (preconnect: PreconnectApi | undefined) => {
    const microphone = await captured;
    const api =
      microphone === null
        ? undefined
        : await markPreconnect({ recording: microphone.recording, api: preconnect });

    marked.resolve(api);
  };

  const release = () => {
    if (state.claimed) return;

    state.claimed = true;
    void captured.then((microphone) => {
      microphone?.recording.discard();
      microphone?.track.stop();
    });
  };

  const publish = async (room: Room) => {
    const microphone = await captured;

    if (microphone === null || state.claimed) return false;

    state.claimed = true;

    const cancelPreconnect = deliverPreconnect({
      room,
      track: microphone.track,
      recording: microphone.recording,
      marked: marked.promise,
    });

    try {
      await room.localParticipant.publishTrack(microphone.track, { source: microphone.source });
      return true;
    } catch (error) {
      cancelPreconnect();
      microphone.track.stop();
      throw error;
    }
  };

  return { publish, mark, release };
};
