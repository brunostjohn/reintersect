import { Effect } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";

export interface OwnVoiceStatus {
  readonly samples: number;
}

export type OwnVoiceLoader = (signal: AbortSignal) => Promise<OwnVoiceStatus>;

const OWN_VOICE_RETRIES = 1;

export const loadOwnVoice: OwnVoiceLoader = (signal) =>
  ReintersectClientRuntime.runPromise(
    Effect.flatMap(APIClient, (client) => client.Voice.getOwnVoice()),
    { signal },
  );

export const ownVoiceQueryOptions = (memberId: string | undefined, load: OwnVoiceLoader) => ({
  queryKey: ["voice", "own", memberId ?? null] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) => load(signal),
  enabled: memberId !== undefined,
  meta: UNPERSISTED_QUERY_META,
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
  retry: OWN_VOICE_RETRIES,
});
