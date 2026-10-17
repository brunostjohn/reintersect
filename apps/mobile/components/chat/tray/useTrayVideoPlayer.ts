import type { SubtitleTrack } from "expo-video";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { claimPlayback, pauseQuietly, releasePlayback } from "./trayVideoRegistry";

const MS_PER_SECOND = 1000;
const TIME_UPDATE_INTERVAL_SECONDS = 0.25;

interface TrayVideoPlayerOptions {
  readonly fileUploadId: string;
  readonly uri: string;
  readonly durationMs: number | null;
}

export const useTrayVideoPlayer = ({ fileUploadId, uri, durationMs }: TrayVideoPlayerOptions) => {
  const played = useRef(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [loadedDurationMs, setLoadedDurationMs] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [failed, setFailed] = useState(false);
  const [subtitles, setSubtitles] = useState<ReadonlyArray<SubtitleTrack>>([]);
  const [subtitle, setSubtitle] = useState<SubtitleTrack | null>(null);

  const player = useVideoPlayer({ uri, contentType: "hls" }, (video) => {
    video.timeUpdateEventInterval = TIME_UPDATE_INTERVAL_SECONDS;
    video.addListener("timeUpdate", ({ currentTime }) =>
      setCurrentTimeMs(Math.floor(currentTime * MS_PER_SECOND)),
    );
    video.addListener("sourceLoad", ({ duration, availableSubtitleTracks }) => {
      setLoadedDurationMs(Math.round(duration * MS_PER_SECOND));
      setSubtitles(availableSubtitleTracks);
      video.play();
    });
    video.addListener("playingChange", ({ isPlaying }) => {
      setPlaying(isPlaying);
      if (!isPlaying) {
        releasePlayback(video);
        return;
      }
      setEnded(false);
      claimPlayback(video);
      if (played.current) return;
      played.current = true;
      captureMobileEvent("video_played", {
        file_upload_id: fileUploadId,
        video_surface: "reply",
        start_source: "controls",
        duration_ms: durationMs,
      });
    });
    video.addListener("playToEnd", () => setEnded(true));
    video.addListener("mutedChange", ({ muted: isMuted }) => setMuted(isMuted));
    video.addListener("playbackRateChange", ({ playbackRate }) => setRate(playbackRate));
    video.addListener("availableSubtitleTracksChange", ({ availableSubtitleTracks }) =>
      setSubtitles(availableSubtitleTracks),
    );
    video.addListener("subtitleTrackChange", ({ subtitleTrack }) => setSubtitle(subtitleTrack));
    video.addListener("statusChange", ({ status }) => setFailed(status === "error"));
  });

  useEffect(() => () => releasePlayback(player), [player]);

  useFocusEffect(useCallback(() => () => pauseQuietly(player), [player]));

  const seek = (timeMs: number) => {
    player.currentTime = timeMs / MS_PER_SECOND;
    setCurrentTimeMs(timeMs);
    setEnded(false);
  };

  return {
    player,
    currentTimeMs,
    durationMs: durationMs ?? loadedDurationMs ?? 0,
    playing,
    ended,
    muted,
    rate,
    failed,
    subtitles,
    subtitle,
    seek,
    togglePlay: () => {
      if (playing) {
        player.pause();
        return;
      }
      if (ended) seek(0);
      player.play();
    },
    play: () => player.play(),
    pause: () => player.pause(),
    toggleMute: () => {
      player.muted = !muted;
    },
    setRate: (next: number) => {
      player.playbackRate = next;
    },
    setSubtitle: (track: SubtitleTrack | null) => {
      player.subtitleTrack = track;
    },
  };
};
