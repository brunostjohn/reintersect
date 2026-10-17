import type { TranscriptPanelState } from "./types";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

const PENDING_POLL_MS = 5000;

const getTranscript = (fileUploadId: string) =>
  Effect.flatMap(APIClient, (client) =>
    client.Videos.getVideoTranscript({ path: { fileUploadId } }),
  );

interface TranscriptPanelSource {
  readonly isError: boolean;
  readonly status: string | undefined;
}

export const transcriptPanelState = ({
  isError,
  status,
}: TranscriptPanelSource): TranscriptPanelState => {
  if (isError) return "error";
  if (status === undefined || status === "Pending") return "loading";

  return "ready";
};

interface TrayTranscriptOptions {
  readonly fileUploadId: string;
  readonly enabled: boolean;
}

export const useTrayTranscript = ({ fileUploadId, enabled }: TrayTranscriptOptions) => {
  const transcript = useQuery({
    enabled,
    queryKey: ["videoTranscript", fileUploadId],
    queryFn: ({ signal }) =>
      ReintersectClientRuntime.runPromise(getTranscript(fileUploadId), { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchInterval: ({ state }) =>
      state.data?.transcriptStatus === "Pending" ? PENDING_POLL_MS : false,
    refetchIntervalInBackground: false,
  });

  return {
    cues: transcript.data?.cues ?? [],
    loaded: transcript.data !== undefined,
    state: transcriptPanelState({
      isError: transcript.isError,
      status: transcript.data?.transcriptStatus,
    }),
    retry: () => {
      void transcript.refetch();
    },
  };
};
