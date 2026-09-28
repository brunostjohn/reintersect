import { Effect } from "effect";
import {
  connectionsQueryKey,
  presentToolkitSummary,
  toolkitQueryKey,
} from "$lib/components/connections";
import { ConnectionsRPCClient, eq } from "$lib/effect";

export const toolkitQueryOptions = (toolkitSlug: string) =>
  eq.queryOptions({
    queryKey: toolkitQueryKey(toolkitSlug),
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* ConnectionsRPCClient;

      return yield* client
        .GetToolkit({ slug: toolkitSlug })
        .pipe(Effect.map(presentToolkitSummary));
    }),
  });

export const connectionsQueryOptions = (memberId: string) =>
  eq.queryOptions({
    queryKey: connectionsQueryKey(memberId),
    refetchOnMount: "always",
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* ConnectionsRPCClient;

      return yield* client.ListConnections();
    }),
  });

interface WatchConnectionOptions {
  readonly chatId: string;
  readonly messageId: string;
  readonly toolCallId: string;
  readonly toolkitSlug: string;
}

export const watchConnectionMutationOptions = ({
  chatId,
  messageId,
  toolCallId,
  toolkitSlug,
}: WatchConnectionOptions) =>
  eq.mutationOptions({
    mutationFn: Effect.fnUntraced(function* (connectedAccountId: string) {
      const client = yield* ConnectionsRPCClient;

      return yield* client.WatchConnection({
        chatId,
        messageId,
        toolCallId,
        connectedAccountId,
        toolkitSlug,
      });
    }),
  });

export const stopConnectionWatchMutationOptions = () =>
  eq.mutationOptions({
    mutationFn: Effect.fnUntraced(function* (watchId: string) {
      const client = yield* ConnectionsRPCClient;

      return yield* client.StopConnectionWatch({ watchId });
    }),
  });
