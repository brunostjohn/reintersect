<script lang="ts">
  import type { ConfigObject, ReconsentView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Match } from "effect";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { AppInstallsRPCClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { ConsentWorkspaces } from "./consentWorkspaces.svelte";
  import ReconsentScreen from "./ReconsentScreen.svelte";

  interface Props {
    installId: string;
  }

  const { installId }: Props = $props();

  const auth = useAuthContext();
  const workspaces = new ConsentWorkspaces();

  const requestQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["appReconsentRequest", auth.orgId, installId],
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: () =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client.GetAppReconsentRequest({ installId }).pipe(
            Effect.map((request): ReconsentView => ({ _tag: "ready", request })),
            Effect.catchTags({
              AppInstallNotFoundError: () => Effect.succeed<ReconsentView>({ _tag: "notFound" }),
              AppReconsentNotRequiredError: () =>
                Effect.succeed<ReconsentView>({ _tag: "upToDate" }),
              AppNotInstallableError: ({ reason }) =>
                Effect.succeed<ReconsentView>({ _tag: "notInstallable", reason }),
              AppsDisabledError: () => Effect.succeed<ReconsentView>({ _tag: "unavailable" }),
            }),
          );
        }),
    }),
  );

  const toIntegrations = () => void goto(resolve("/(app)/settings/workspace/integrations"));

  const approveMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["appReconsentApprove"],
      mutationFn: (config: ConfigObject | undefined) =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client
            .ApproveAppReconsent(config === undefined ? { installId } : { installId, config })
            .pipe(
              Effect.as({ _tag: "approved" as const }),
              Effect.catchTags({
                AppInstallConfigInvalidError: ({ issues }) =>
                  Effect.succeed({ _tag: "config" as const, issues }),
                AppInstallNotFoundError: () => Effect.succeed({ _tag: "stale" as const }),
                AppReconsentNotRequiredError: () => Effect.succeed({ _tag: "stale" as const }),
                AppNotInstallableError: () => Effect.succeed({ _tag: "stale" as const }),
                AppInstallNotPermittedError: () => Effect.succeed({ _tag: "stale" as const }),
                AppsDisabledError: () => Effect.succeed({ _tag: "stale" as const }),
              }),
            );
        }),
      onSuccess: (outcome) =>
        Match.value(outcome).pipe(
          Match.tag("approved", toIntegrations),
          Match.tag("stale", () => void requestQuery.refetch()),
          Match.tag("config", () => undefined),
          Match.exhaustive,
        ),
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_reconsent_failed());
      },
    }),
  );

  const view = $derived.by((): ReconsentView => {
    if (requestQuery.data) return requestQuery.data;
    if (requestQuery.isError) return { _tag: "failed" };

    return { _tag: "loading" };
  });

  const serverIssues = $derived(
    approveMutation.data?._tag === "config" ? approveMutation.data.issues : [],
  );

  useTitle((titleStore) => {
    titleStore.title = m.apps_install_reconsent_page_title();
  });
</script>

<ReconsentScreen
  {view}
  workspace={workspaces.current}
  workspaces={workspaces.workspaces}
  switchingWorkspace={workspaces.switching}
  approving={approveMutation.isPending}
  {serverIssues}
  onswitchworkspace={workspaces.switchTo}
  onapprove={(config) => approveMutation.mutate(config)}
  ondecline={toIntegrations}
  onretry={() => void requestQuery.refetch()}
/>
