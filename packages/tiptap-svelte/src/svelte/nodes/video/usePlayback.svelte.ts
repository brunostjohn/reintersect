import type { VideoAdapter } from "./adapter.ts";
import { createQuery, skipToken } from "@tanstack/svelte-query";
import { useVideoAdapter } from "./adapter.ts";

const TOKEN_REFRESH_LEAD_MS = 60_000;
const MIN_TOKEN_REFRESH_DELAY_MS = 5000;

export const videoPlaybackQueryOptions = (
  adapter: VideoAdapter | undefined,
  fileUploadId: string,
) =>
  adapter?.playbackQueryOptions(fileUploadId) ?? {
    queryKey: ["video-playback-unavailable", fileUploadId],
    queryFn: skipToken,
  };

export const usePlayback = (fileUploadId: () => string, enabled: () => boolean) => {
  const adapter = useVideoAdapter();

  return createQuery(() => ({
    ...videoPlaybackQueryOptions(adapter, fileUploadId()),
    enabled: enabled(),
    refetchInterval: (query) => {
      const expiresAt = query.state.data?.expiresAt ?? null;
      if (expiresAt === null) return false;

      return Math.max(expiresAt - Date.now() - TOKEN_REFRESH_LEAD_MS, MIN_TOKEN_REFRESH_DELAY_MS);
    },
    refetchIntervalInBackground: false,
  }));
};
