import { EXCLUDED_APP_STREAMS_MAX } from "@reintersect/zero";

interface AppStreamScopeOptions {
  streams: ReadonlyArray<{
    readonly id: string;
    readonly subscriptions?: { readonly subscribed: boolean } | undefined;
  }>;
  requestedStreamId?: string | null;
  showAll: boolean;
}

export const appStreamScope = ({ streams, requestedStreamId, showAll }: AppStreamScopeOptions) => {
  const appStreamId = streams.find(({ id }) => id === requestedStreamId)?.id;
  const excludedStreamIds =
    appStreamId === undefined && !showAll
      ? streams
          .filter((stream) => stream.subscriptions?.subscribed === false)
          .map(({ id }) => id)
          .slice(0, EXCLUDED_APP_STREAMS_MAX)
      : [];

  return { appStreamId, excludedStreamIds };
};
