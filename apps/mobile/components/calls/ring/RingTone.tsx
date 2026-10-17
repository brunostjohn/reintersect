import { captureException } from "@sentry/react-native";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useEffect } from "react";
import { haptics } from "@/lib/haptics";

const RING_SOUND = require("@/assets/sounds/ring.wav") as number;

const RING_INTERVAL_MS = 2400;

export const RingTone = () => {
  const player = useAudioPlayer(RING_SOUND);

  useEffect(() => {
    player.loop = true;
    void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "doNotMix" }).then(
      () => player.play(),
      captureException,
    );

    return () => player.pause();
  }, [player]);

  useEffect(() => {
    haptics.warning();

    const timer = setInterval(haptics.warning, RING_INTERVAL_MS);

    return () => clearInterval(timer);
  }, []);

  return null;
};
