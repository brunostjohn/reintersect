import type { VideoPlayer } from "expo-video";

const PLAYING = new Set<VideoPlayer>();

export const pauseQuietly = (player: VideoPlayer) => {
  try {
    player.pause();
  } catch {
    PLAYING.delete(player);
  }
};

export const claimPlayback = (player: VideoPlayer) => {
  for (const other of PLAYING) {
    if (other !== player) pauseQuietly(other);
  }
  PLAYING.add(player);
};

export const releasePlayback = (player: VideoPlayer) => {
  PLAYING.delete(player);
};
