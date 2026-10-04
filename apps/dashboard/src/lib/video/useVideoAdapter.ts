import type { VideoAssetData, VideoOutcome } from "@reintersect/tiptap-svelte";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  attachmentThumbUrl,
  attachmentVariantUrl,
  fromTanstackQuery,
  fromZeroQuery,
  getVideoThumbnailUrl,
  largestVariantUrl,
  refreshableQuery,
  setVideoAdapter,
} from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { createQuery } from "@tanstack/svelte-query";
import { Effect, Option } from "effect";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";
import { wrapApollo } from "$lib/utils";
import { resolveMomentHref } from "./resolveMomentHref.ts";

const PLAYBACK_STALE_TIME_MS = 30_000;
const TOKEN_REFRESH_LEAD_MS = 60_000;
const MIN_TOKEN_REFRESH_DELAY_MS = 5000;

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

const playbackQueryOptions = (fileUploadId: string) => ({
  queryKey: ["videoPlayback", fileUploadId],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Videos.getVideoPlayback({ path: { fileUploadId } }),
      ),
      { signal },
    ),
  staleTime: PLAYBACK_STALE_TIME_MS,
});

const transcriptQueryOptions = (fileUploadId: string) => ({
  queryKey: ["videoTranscript", fileUploadId],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Videos.getVideoTranscript({ path: { fileUploadId } }),
      ),
      { signal },
    ),
  staleTime: Number.POSITIVE_INFINITY,
});

export const provideVideoAdapter = () => {
  const z = useZero();

  setVideoAdapter({
    useAsset: (args) => {
      const row = fromZeroQuery(
        useZeroQuery(() =>
          queries.videoAssets.byFileUploadId({ fileUploadId: args().fileUploadId }),
        ),
        {
          transformData: (asset): VideoAssetData => ({
            status: PLAYBACK_STATUSES[asset.status],
            playbackId: asset.playbackId,
            aspectRatio: asset.aspectRatio,
            durationMs: asset.durationMs,
            transcriptStatus: asset.transcriptStatus,
            posterUrl:
              asset.fileUpload?.transformStatus === "Completed"
                ? largestVariantUrl({
                    variantUrl: attachmentVariantUrl,
                    fileUploadId: args().fileUploadId,
                    title: args().title,
                    width: asset.fileUpload.width,
                  })
                : null,
            blurhash: asset.fileUpload?.blurhash ?? null,
          }),
        },
      );
      const probeQuery = createQuery(() => ({
        ...playbackQueryOptions(args().fileUploadId),
        enabled: row.status === "notFound",
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      }));
      const probe = fromTanstackQuery(probeQuery, {
        transformData: (playback): VideoAssetData => ({
          status: "preparing",
          playbackId: playback.playbackId,
          aspectRatio: playback.aspectRatio,
          durationMs: playback.durationMs,
          transcriptStatus: "None",
          posterUrl: null,
          blurhash: null,
        }),
      });
      const source = () => (row.status === "notFound" ? probe : row);

      return {
        get current() {
          return source().current;
        },
        get status() {
          return source().status;
        },
        get stale() {
          return source().stale;
        },
        get error() {
          return source().error;
        },
        get details() {
          return source().details;
        },
      };
    },
    usePlayback: (args) => {
      const query = createQuery(() => ({
        ...playbackQueryOptions(args().fileUploadId),
        enabled: args().enabled,
        refetchInterval: ({ state }) => {
          const expiresAt = state.data?.expiresAt ?? null;
          if (expiresAt === null) return false;

          return Math.max(
            expiresAt - Date.now() - TOKEN_REFRESH_LEAD_MS,
            MIN_TOKEN_REFRESH_DELAY_MS,
          );
        },
        refetchIntervalInBackground: false,
      }));

      return refreshableQuery(
        fromTanstackQuery(query, {
          transformData: (playback) => ({
            ...playback,
            status: PLAYBACK_STATUSES[playback.status],
          }),
        }),
        () => void query.refetch(),
      );
    },
    useTranscript: (args) => {
      const query = createQuery(() => ({
        ...transcriptQueryOptions(args().fileUploadId),
        enabled: args().enabled,
      }));

      return refreshableQuery(fromTanstackQuery(query), () => void query.refetch());
    },
    useMomentReactions: (args) =>
      fromZeroQuery(
        useZeroQuery(() =>
          queries.videoMomentReactions.byFileUploadId({ fileUploadId: args().fileUploadId }),
        ),
        {
          transformData: (reactions) =>
            reactions.map((reaction) => ({
              id: reaction.id,
              emoji: reaction.emoji,
              timeMs: reaction.timeMs,
              actorName: userDisplayName(reaction.member?.user, "") || undefined,
              actorImage: wrapApollo(reaction.member?.user?.image) ?? null,
              own: reaction.memberId === z.context?.memberId,
            })),
        },
      ),
    posterSources: (fileUploadId) => [
      attachmentThumbUrl({ fileUploadId }),
      getVideoThumbnailUrl(fileUploadId),
    ],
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
