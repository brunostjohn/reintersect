import { queryOptions } from "@tanstack/react-query";
import { Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

export const workspaceAccessQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["workspaceAccess", userId],
    queryFn: ({ signal }) =>
      ReintersectClientRuntime.runPromise(
        Effect.flatMap(APIClient, (client) => client.User.getAuthData()),
        { signal },
      ).then((data) => data.workspaceAccess),
    enabled: userId.length > 0,
    retry: false,
  });
