<script lang="ts">
  import type { CliDeviceDecidedError } from "@reintersect/backend/client";
  import type { CliApprovalViewState, CliDeviceRequest } from "./types";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { CliDeviceRPCClient, eq } from "$lib/effect";
  import CliApprovalView from "./CliApprovalView.svelte";

  interface Props {
    code: string;
  }

  const { code }: Props = $props();

  const auth = useAuthContext();

  const closedRequestCases = {
    CliDeviceNotFoundError: () => Effect.succeed<CliApprovalViewState>({ _tag: "notFound" }),
    CliDeviceDecidedError: ({ decision }: CliDeviceDecidedError) =>
      Effect.succeed<CliApprovalViewState>({ _tag: "used", decision }),
    AppsDisabledError: () => Effect.succeed<CliApprovalViewState>({ _tag: "unavailable" }),
  };

  const requestQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["cliDeviceRequest", auth.orgId, code],
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: () =>
        Effect.gen(function* () {
          const client = yield* CliDeviceRPCClient;

          return yield* client.GetCliDeviceRequest({ userCode: code }).pipe(
            Effect.map((request): CliApprovalViewState => ({ _tag: "pending", request })),
            Effect.catchTags(closedRequestCases),
          );
        }),
    }),
  );

  const approveMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["cliDeviceApprove"],
      mutationFn: (request: CliDeviceRequest) =>
        Effect.gen(function* () {
          const client = yield* CliDeviceRPCClient;

          return yield* client.ApproveCliDevice({ userCode: request.userCode }).pipe(
            Effect.as<CliApprovalViewState>({ _tag: "approved", request }),
            Effect.catchTags({
              CliApiKeyUnavailableError: () =>
                Effect.succeed<CliApprovalViewState>({
                  _tag: "pending",
                  request,
                  problem: "keyUnavailable",
                }),
              ...closedRequestCases,
            }),
          );
        }),
      onError: (error) => captureException(error),
    }),
  );

  const denyMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["cliDeviceDeny"],
      mutationFn: (request: CliDeviceRequest) =>
        Effect.gen(function* () {
          const client = yield* CliDeviceRPCClient;

          return yield* client
            .DenyCliDevice({ userCode: request.userCode })
            .pipe(
              Effect.as<CliApprovalViewState>({ _tag: "denied", request }),
              Effect.catchTags(closedRequestCases),
            );
        }),
      onError: (error) => captureException(error),
    }),
  );

  const decisionFailed = $derived(approveMutation.isError || denyMutation.isError);

  const view = $derived.by((): CliApprovalViewState => {
    const current = denyMutation.data ?? approveMutation.data ?? requestQuery.data;

    if (current?._tag === "pending" && decisionFailed) return { ...current, problem: "failed" };
    if (current) return current;
    if (requestQuery.isError) return { _tag: "failed" };

    return { _tag: "loading" };
  });

  const pending = $derived.by(() => {
    if (approveMutation.isPending) return "approve" as const;
    if (denyMutation.isPending) return "deny" as const;

    return undefined;
  });
</script>

<CliApprovalView
  {view}
  {pending}
  onapprove={(request) => approveMutation.mutate(request)}
  ondeny={(request) => denyMutation.mutate(request)}
  onretry={() => void requestQuery.refetch()}
/>
