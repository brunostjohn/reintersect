import { Cuid2Schema } from "@reintersect/effect/schema";
import { useQuery } from "@tanstack/react-query";
import { Effect, Schema } from "effect";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

const PENDING_POLL_MS = 5000;
const TOKEN_REFRESH_LEAD_MS = 60_000;
const PLAYBACK_STALE_MS = 30_000;

const isFileUploadId = Schema.is(Cuid2Schema);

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

interface MuxStreamOptions {
  readonly playbackId: string | null | undefined;
  readonly token: string | null | undefined;
}

export const muxStreamUri = ({ playbackId, token }: MuxStreamOptions) =>
  playbackId && token
    ? `https://stream.mux.com/${encodeURIComponent(playbackId)}.m3u8?token=${encodeURIComponent(token)}`
    : null;

export const muxStoryboardUri = ({ playbackId, token }: MuxStreamOptions) =>
  playbackId && token
    ? `https://image.mux.com/${encodeURIComponent(playbackId)}/storyboard.vtt?token=${encodeURIComponent(token)}`
    : null;

export const isPendingPlayback = (status: string | undefined) =>
  status === undefined || status === "Uploading" || status === "Preparing";

interface PlaybackRefreshState {
  readonly status: string;
  readonly expiresAt: number | null;
}

export const playbackRefetchInterval = (
  data: PlaybackRefreshState | null | undefined,
  now: number,
) => {
  if (data === null) return false;
  if (data === undefined || isPendingPlayback(data.status)) return PENDING_POLL_MS;
  if (data.status === "Errored" || data.expiresAt === null) return false;

  return Math.max(data.expiresAt - now - TOKEN_REFRESH_LEAD_MS, PENDING_POLL_MS);
};

interface TrayVideoPlaybackOptions {
  readonly fileUploadId: string;
  readonly enabled: boolean;
}

export const useTrayVideoPlayback = ({ fileUploadId, enabled }: TrayVideoPlaybackOptions) => {
  const playback = useQuery({
    enabled,
    queryKey: ["videoPlayback", fileUploadId],
    queryFn: ({ signal }) =>
      ReintersectClientRuntime.runPromise(getPlayback(fileUploadId), { signal }),
    staleTime: PLAYBACK_STALE_MS,
    refetchInterval: ({ state }) => playbackRefetchInterval(state.data, Date.now()),
    refetchIntervalInBackground: false,
  });
  const { data } = playback;
  const playbackId = data?.playbackId;

  return {
    uri: muxStreamUri({ playbackId, token: data?.tokens?.playback }),
    storyboardUri: muxStoryboardUri({ playbackId, token: data?.tokens?.storyboard }),
    status: data?.status,
    durationMs: data?.durationMs ?? null,
    unavailable: data === null,
    failed: playback.isError,
    refresh: () => playback.refetch().then((result) => result.isSuccess),
  };
};
