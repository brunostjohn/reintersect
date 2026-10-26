import type { PublishRequest } from "./publishRequest";
import { m } from "@reintersect/copy/messages";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import { eq } from "@/lib/effect/client";
import { AppPublishRequestsRPCClient } from "@/lib/effect/rpc";
import { showToast } from "@/lib/toast";

type PublishView =
  | { readonly _tag: "ready"; readonly request: PublishRequest }
  | { readonly _tag: "missing" };

type PublishOutcome =
  | { readonly _tag: "decided"; readonly request: PublishRequest }
  | { readonly _tag: "stale" }
  | { readonly _tag: "review" };

const STALE = () => Effect.succeed<PublishOutcome>({ _tag: "stale" });

const REVIEW = () => Effect.succeed<PublishOutcome>({ _tag: "review" });

const load = Effect.fnUntraced(function* (requestId: string) {
  const client = yield* AppPublishRequestsRPCClient;

  return yield* client.GetAppPublishRequest({ requestId }).pipe(
    Effect.map((request): PublishView => ({ _tag: "ready", request })),
    Effect.catchTags({
      AppPublishRequestNotFoundError: () => Effect.succeed<PublishView>({ _tag: "missing" }),
      AppsDisabledError: () => Effect.succeed<PublishView>({ _tag: "missing" }),
    }),
  );
});

const approve = Effect.fnUntraced(function* (requestId: string) {
  const client = yield* AppPublishRequestsRPCClient;

  return yield* client.ApproveAppPublishRequest({ requestId }).pipe(
    Effect.map((request): PublishOutcome => ({ _tag: "decided", request })),
    Effect.catchTags({
      AppInstallConfigInvalidError: REVIEW,
      AppPublishRequestBlockedError: REVIEW,
      AppNotInstallableError: REVIEW,
      AppPublishRequestDecidedError: STALE,
      AppPublishRequestNotPermittedError: STALE,
      AppPublishRequestNotFoundError: STALE,
      AppsDisabledError: STALE,
    }),
  );
});

const decline = Effect.fnUntraced(function* (requestId: string) {
  const client = yield* AppPublishRequestsRPCClient;

  return yield* client.DeclineAppPublishRequest({ requestId }).pipe(
    Effect.map((request): PublishOutcome => ({ _tag: "decided", request })),
    Effect.catchTags({
      AppPublishRequestDecidedError: STALE,
      AppPublishRequestNotPermittedError: STALE,
      AppPublishRequestNotFoundError: STALE,
      AppsDisabledError: STALE,
    }),
  );
});

const PUBLISH_REQUEST_STALE_MS = 5000;

export const publishRequestQueryOptions = (requestId: string) =>
  eq.queryOptions({
    queryKey: ["activityPublishRequest", requestId],
    staleTime: PUBLISH_REQUEST_STALE_MS,
    retry: false,
    queryFn: () => load(requestId),
  });

export const usePublishRequest = (requestId: string) => {
  const queryClient = useQueryClient();
  const options = publishRequestQueryOptions(requestId);
  const { queryKey } = options;
  const query = useQuery(options);
  const settle = (outcome: PublishOutcome) => {
    if (outcome._tag === "decided") {
      queryClient.setQueryData(queryKey, { _tag: "ready", request: outcome.request });
      return;
    }
    if (outcome._tag === "review") {
      showToast({ kind: "error", title: m.activity_publish_needs_review() });
    }

    void query.refetch();
  };
  const approveMutation = useMutation(
    eq.mutationOptions({
      mutationFn: () => approve(requestId),
      onSuccess: settle,
      onError: () =>
        showToast({
          kind: "error",
          title: m.apps_install_publish_failed({
            app: query.data?._tag === "ready" ? query.data.request.app.name : "",
          }),
        }),
    }),
  );
  const declineMutation = useMutation(
    eq.mutationOptions({
      mutationFn: () => decline(requestId),
      onSuccess: settle,
      onError: () => showToast({ kind: "error", title: m.apps_install_publish_decline_failed() }),
    }),
  );

  return {
    request: query.data?._tag === "ready" ? query.data.request : null,
    missing: query.data?._tag === "missing",
    failed: query.isError,
    retry: () => void query.refetch(),
    pending: approveMutation.isPending || declineMutation.isPending,
    approve: () => approveMutation.mutate(undefined),
    decline: () => declineMutation.mutate(undefined),
  };
};
