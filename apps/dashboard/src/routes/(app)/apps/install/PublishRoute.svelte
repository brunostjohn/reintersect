<script lang="ts">
  import type { PublishOutcome, PublishProblem, PublishView } from "./publishTypes";
  import type { ConfigObject } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { mutators } from "@reintersect/zero";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Match } from "effect";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZero } from "$lib/components/zero";
  import { AppPublishRequestsRPCClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { ConsentWorkspaces } from "./consentWorkspaces.svelte";
  import PublishScreen from "./PublishScreen.svelte";

  interface Props {
    requestId: string;
  }

  const { requestId }: Props = $props();

  const auth = useAuthContext();
  const z = useZero();
  const queryClient = useQueryClient();
  const workspaces = new ConsentWorkspaces();

  const queryKey = $derived(["appPublishRequest", auth.orgId, requestId]);

  const requestQuery = createQuery(() =>
    eq.queryOptions({
      queryKey,
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: () =>
        Effect.gen(function* () {
          const client = yield* AppPublishRequestsRPCClient;

          return yield* client.GetAppPublishRequest({ requestId }).pipe(
            Effect.map((request): PublishView => ({ _tag: "ready", request })),
            Effect.catchTags({
              AppPublishRequestNotFoundError: () =>
                Effect.succeed<PublishView>({ _tag: "notFound" }),
              AppsDisabledError: () => Effect.succeed<PublishView>({ _tag: "unavailable" }),
            }),
          );
        }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default)),
    }),
  );

  const ready = $derived(
    requestQuery.data?._tag === "ready" ? requestQuery.data.request : undefined,
  );
  const opened = $derived(ready !== undefined);

  $effect(() => {
    if (!opened) return;

    z.mutate(
      mutators.notifications.markReadByReadKey({
        readKey: NotificationKeys.appPublishRequest(requestId),
      }),
    );
  });

  const settle = (outcome: PublishOutcome) =>
    Match.value(outcome).pipe(
      Match.tag("decided", ({ request }) => {
        queryClient.setQueryData(queryKey, { _tag: "ready", request } satisfies PublishView);
      }),
      Match.tag("stale", () => void requestQuery.refetch()),
      Match.tag("failed", () =>
        toast.error(m.apps_install_publish_failed({ app: ready?.app.name ?? "" })),
      ),
      Match.orElse(() => undefined),
    );

  const approveMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["appPublishApprove", requestId],
      mutationFn: (config: ConfigObject | undefined) =>
        Effect.gen(function* () {
          const client = yield* AppPublishRequestsRPCClient;

          return yield* client
            .ApproveAppPublishRequest(config === undefined ? { requestId } : { requestId, config })
            .pipe(
              Effect.map((request): PublishOutcome => ({ _tag: "decided", request })),
              Effect.catchTags({
                AppInstallConfigInvalidError: ({ issues }) =>
                  Effect.succeed<PublishOutcome>({ _tag: "config", issues }),
                AppPublishRequestBlockedError: ({ reason, message }) =>
                  Effect.succeed<PublishOutcome>({ _tag: "blocked", reason, message }),
                AppNotInstallableError: () => Effect.succeed<PublishOutcome>({ _tag: "suspended" }),
                AppPublishFailedError: () => Effect.succeed<PublishOutcome>({ _tag: "failed" }),
                AppPublishRequestDecidedError: () =>
                  Effect.succeed<PublishOutcome>({ _tag: "stale" }),
                AppPublishRequestNotPermittedError: () =>
                  Effect.succeed<PublishOutcome>({ _tag: "stale" }),
                AppPublishRequestNotFoundError: () =>
                  Effect.succeed<PublishOutcome>({ _tag: "stale" }),
                AppsDisabledError: () => Effect.succeed<PublishOutcome>({ _tag: "stale" }),
              }),
            );
        }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default)),
      onSuccess: settle,
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_publish_failed({ app: ready?.app.name ?? "" }));
      },
    }),
  );

  const declineMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["appPublishDecline", requestId],
      mutationFn: () =>
        Effect.gen(function* () {
          const client = yield* AppPublishRequestsRPCClient;

          return yield* client.DeclineAppPublishRequest({ requestId }).pipe(
            Effect.map((request): PublishOutcome => ({ _tag: "decided", request })),
            Effect.catchTags({
              AppPublishRequestDecidedError: () =>
                Effect.succeed<PublishOutcome>({ _tag: "stale" }),
              AppPublishRequestNotPermittedError: () =>
                Effect.succeed<PublishOutcome>({ _tag: "stale" }),
              AppPublishRequestNotFoundError: () =>
                Effect.succeed<PublishOutcome>({ _tag: "stale" }),
              AppsDisabledError: () => Effect.succeed<PublishOutcome>({ _tag: "stale" }),
            }),
          );
        }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default)),
      onSuccess: settle,
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_publish_decline_failed());
      },
    }),
  );

  const view = $derived.by((): PublishView => {
    if (requestQuery.data) return requestQuery.data;
    if (requestQuery.isError) return { _tag: "failed" };

    return { _tag: "loading" };
  });

  const approval = $derived(approveMutation.data);
  const serverIssues = $derived(approval?._tag === "config" ? approval.issues : []);
  const problem = $derived<PublishProblem | undefined>(
    approval?._tag === "blocked" || approval?._tag === "suspended" ? approval : undefined,
  );

  const pending = $derived.by(() => {
    if (approveMutation.isPending) return "approve" as const;
    if (declineMutation.isPending) return "decline" as const;

    return undefined;
  });

  useTitle((titleStore) => {
    titleStore.title = m.apps_install_publish_page_title();
  });
</script>

<PublishScreen
  {view}
  workspace={workspaces.current}
  workspaces={workspaces.workspaces}
  switchingWorkspace={workspaces.switching}
  {pending}
  {serverIssues}
  {problem}
  onswitchworkspace={workspaces.switchTo}
  onapprove={(config) => approveMutation.mutate(config)}
  ondecline={() => declineMutation.mutate(undefined)}
  onretry={() => void requestQuery.refetch()}
/>
