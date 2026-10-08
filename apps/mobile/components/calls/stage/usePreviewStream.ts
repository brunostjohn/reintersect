import type { MediaStream } from "@livekit/react-native-webrtc";
import { mediaDevices } from "@livekit/react-native-webrtc";
import { useEffect, useState } from "react";

const releaseStream = (stream: MediaStream) => {
  for (const track of stream.getTracks()) track.stop();

  stream.release();
};

export const usePreviewStream = (enabled: boolean) => {
  const [stream, setStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const preview: { active: boolean; stream: MediaStream | null } = { active: true, stream: null };

    void mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user" } }).then(
      (acquired) => {
        if (!preview.active) {
          releaseStream(acquired);
          return;
        }

        preview.stream = acquired;
        setStream(acquired);
      },
      () => undefined,
    );

    return () => {
      preview.active = false;

      if (preview.stream !== null) releaseStream(preview.stream);

      setStream(null);
    };
  }, [enabled]);

  return stream;
};
