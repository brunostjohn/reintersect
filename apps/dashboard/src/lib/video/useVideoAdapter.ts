import type { VideoOutcome } from "@reintersect/tiptap-svelte";
import { setVideoAdapter } from "@reintersect/tiptap-svelte";
import { useZero } from "@reintersect/zero-svelte";
import { Effect, Option } from "effect";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";
import { wrapApollo } from "$lib/utils";
import { resolveMomentHref } from "./resolveMomentHref.ts";

const PLAYBACK_STALE_TIME_MS = 30_000;

const PLAYBACK_STATUSES = {
  Uploading: "uploading",
  Preparing: "preparing",
  Ready: "ready",
  Errored: "errored",
} as const;

const captureOutcome = (outcome: VideoOutcome) => {
  switch (outcome.event) {
    case "video_played":
      analytics.capture("video_played", {
        file_upload_id: outcome.fileUploadId,
        video_surface: outcome.surface,
        start_source: outcome.startSource,
        duration_ms: outcome.durationMs,
      });
      break;
    case "video_transcript_opened":
      analytics.capture("video_transcript_opened", {
        file_upload_id: outcome.fileUploadId,
        video_surface: outcome.surface,
        cue_count: outcome.cueCount,
      });
      break;
  }
};

export const provideVideoAdapter = () => {
  const z = useZero();

  setVideoAdapter({
    playbackQueryOptions: (fileUploadId) => ({
      queryKey: ["videoPlayback", fileUploadId],
      queryFn: ({ signal }) =>
        ReintersectClientRuntime.runPromise(
          Effect.gen(function* () {
            const client = yield* APIClient;
            const playback = yield* client.Videos.getVideoPlayback({ path: { fileUploadId } });

            return { ...playback, status: PLAYBACK_STATUSES[playback.status] };
          }),
          { signal },
        ),
      staleTime: PLAYBACK_STALE_TIME_MS,
    }),
    transcriptQueryOptions: (fileUploadId) => ({
      queryKey: ["videoTranscript", fileUploadId],
      queryFn: ({ signal }) =>
        ReintersectClientRuntime.runPromise(
          Effect.flatMap(APIClient, (client) =>
            client.Videos.getVideoTranscript({ path: { fileUploadId } }),
          ),
          { signal },
        ),
      staleTime: Number.POSITIVE_INFINITY,
    }),
    imageResolver: wrapApollo,
    openMoment: async (moment) => {
      const zero = z.current;
      if (!zero) return "unavailable";

      const href = await resolveMomentHref({ zero, moment });
      if (Option.isNone(href)) return "unavailable";

      await goto(href.value);
      return "navigated";
    },
    onOutcome: captureOutcome,
  });
};
