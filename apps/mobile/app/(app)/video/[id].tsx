import { m } from "@reintersect/copy/messages";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { videoMomentLabel } from "@reintersect/tiptap/isomorphic";
import { useQuery } from "@tanstack/react-query";
import { Effect, Schema } from "effect";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import {
  PRESENCE_SLOW_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { useVideoOrigin } from "@/components/video/useVideoOrigin";
import { VideoPlaybackStatus } from "@/components/video/VideoPlaybackStatus";
import { VideoPlayerScreen } from "@/components/video/VideoPlayerScreen";
import { transcriptStateOf } from "@/components/video/VideoTranscript";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

const PENDING_POLL_MS = 5000;
const TOKEN_REFRESH_LEAD_MS = 60_000;

const isFileUploadId = Schema.is(Cuid2Schema);
const FILL = { flex: 1 };

const getPlayback = (fileUploadId: string) =>
  Effect.if(isFileUploadId(fileUploadId), {
    onFalse: () => Effect.succeed(null),
    onTrue: () =>
      Effect.flatMap(APIClient, (client) =>
        client.Videos.getVideoPlayback({ path: { fileUploadId } }),
      ).pipe(
        Effect.catchTags({
          NotFoundError: () => Effect.succeed(null),
          NotAllowedError: () => Effect.succeed(null),
        }),
      ),
  });

const getTranscript = (fileUploadId: string) =>
  Effect.flatMap(APIClient, (client) =>
    client.Videos.getVideoTranscript({ path: { fileUploadId } }),
  );

export default function VideoScreen() {
  const { id, timeMs, title } = useLocalSearchParams<{
    id: string;
    timeMs?: string;
    title?: string;
  }>();
  const { upload } = useVideoOrigin(id);
  const name = videoMomentLabel(title ?? upload?.fileName ?? "") || m.video_untitled();
  const requestedTime = Number(timeMs);
  const startMs = Number.isFinite(requestedTime) && requestedTime >= 0 ? requestedTime : 0;
  const [playerAttempt, setPlayerAttempt] = useState(0);

  const playback = useQuery({
    queryKey: ["videoPlayback", id],
    queryFn: ({ signal }) => ReintersectClientRuntime.runPromise(getPlayback(id), { signal }),
    staleTime: 30_000,
    refetchInterval: (query) => {
      const { data } = query.state;
      if (data === null) return false;
      if (!data || data.status === "Uploading" || data.status === "Preparing") {
        return PENDING_POLL_MS;
      }
      if (data.status === "Errored" || data.expiresAt === null) return false;
      return Math.max(data.expiresAt - Date.now() - TOKEN_REFRESH_LEAD_MS, PENDING_POLL_MS);
    },
    refetchIntervalInBackground: false,
  });
  const transcript = useQuery({
    enabled: isFileUploadId(id),
    queryKey: ["videoTranscript", id],
    queryFn: ({ signal }) => ReintersectClientRuntime.runPromise(getTranscript(id), { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchInterval: (query) =>
      query.state.data?.transcriptStatus === "Pending" ? PENDING_POLL_MS : false,
    refetchIntervalInBackground: false,
  });

  const tokens = playback.data?.tokens;
  const playbackId = playback.data?.playbackId;
  const uri =
    tokens?.playback && playbackId
      ? `https://stream.mux.com/${encodeURIComponent(playbackId)}.m3u8?token=${encodeURIComponent(tokens.playback)}`
      : null;
  const cues = transcript.data?.cues ?? [];
  const reduceMotion = useReducedMotion();
  const [playableAtOpen] = useState(uri !== null);
  const statusShown = !playback.isPending && uri === null;
  const retryPlayback = () => {
    void playback.refetch().then((result) => {
      if (result.isSuccess) setPlayerAttempt((attempt) => attempt + 1);
    });
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: statusShown ? name : "" }} />
      {uri ? (
        <Animated.View
          key="player"
          style={FILL}
          entering={playableAtOpen ? undefined : presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS)}
        >
          <VideoPlayerScreen
            key={`${id}:${startMs}:${playerAttempt}`}
            fileUploadId={id}
            uri={uri}
            startMs={startMs}
            durationMs={playback.data?.durationMs ?? null}
            aspectRatio={playback.data?.aspectRatio ?? null}
            cues={cues}
            transcriptState={transcriptStateOf({
              isPending: transcript.isPending,
              isError: transcript.isError,
              status: transcript.data?.transcriptStatus,
              cueCount: cues.length,
            })}
            onTranscriptRetry={() => {
              void transcript.refetch();
            }}
            onPlaybackRetry={retryPlayback}
          />
        </Animated.View>
      ) : (
        <Animated.View key="status" style={FILL} exiting={presenceFadeOut(reduceMotion)}>
          <VideoPlaybackStatus
            unavailable={playback.data === null}
            isError={playback.isError}
            status={playback.data?.status}
            onRetry={retryPlayback}
          />
        </Animated.View>
      )}
    </View>
  );
}
