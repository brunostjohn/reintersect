<script lang="ts">
  import type { AppInstallKind, ConfigObject, DirectInstallView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, keepPreviousData } from "@tanstack/svelte-query";
  import { Effect, Match } from "effect";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { AppInstallsRPCClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { ConsentWorkspaces } from "./consentWorkspaces.svelte";
  import DirectInstallScreen from "./DirectInstallScreen.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();

  const auth = useAuthContext();
  const workspaces = new ConsentWorkspaces();

  let kind = $state<AppInstallKind>("workspace");
  let leaving = $state(false);

  const requestQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["appDirectInstallRequest", auth.orgId, appId, kind],
      retry: false,
      refetchOnWindowFocus: false,
      placeholderData: keepPreviousData,
      queryFn: () =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client.GetAppDirectInstallRequest({ appId, kind }).pipe(
            Effect.map((request): DirectInstallView => ({ _tag: "ready", request })),
            Effect.catchTags({
              AppNotFoundError: () => Effect.succeed<DirectInstallView>({ _tag: "notFound" }),
              AppNotInstallableError: ({ reason }) =>
                Effect.succeed<DirectInstallView>({ _tag: "notInstallable", reason }),
              AppsDisabledError: () => Effect.succeed<DirectInstallView>({ _tag: "unavailable" }),
            }),
          );
        }),
    }),
  );

  const ready = $derived(
    requestQuery.data?._tag === "ready" ? requestQuery.data.request : undefined,
  );
  const appName = $derived(ready?.app.name ?? "");
  const returnTo = $derived(
    ready?.app.sameWorkspace === false
      ? {
          href: resolve("/(app)/settings/workspace/integrations"),
          label: m.apps_install_go_to_integrations(),
        }
      : {
          href: resolve(`/settings/developer/apps/${appId}/installs`),
          label: m.apps_install_direct_back({ app: appName }),
        },
  );

  const leave = () => {
    leaving = true;
    void goto(returnTo.href);
  };

  const approveMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["appDirectInstallApprove", appId],
      mutationFn: (config: ConfigObject) =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client.ApproveAppDirectInstall({ appId, kind, config }).pipe(
            Effect.as({ _tag: "approved" as const }),
            Effect.catchTags({
              AppInstallConfigInvalidError: ({ issues }) =>
                Effect.succeed({ _tag: "config" as const, issues }),
              AppNotFoundError: () => Effect.succeed({ _tag: "stale" as const }),
              AppNotInstallableError: () => Effect.succeed({ _tag: "stale" as const }),
              AppInstallNotPermittedError: () => Effect.succeed({ _tag: "stale" as const }),
              AppsDisabledError: () => Effect.succeed({ _tag: "stale" as const }),
            }),
          );
        }),
      onSuccess: (outcome) =>
        Match.value(outcome).pipe(
          Match.tag("approved", leave),
          Match.tag("stale", () => void requestQuery.refetch()),
          Match.tag("config", () => undefined),
          Match.exhaustive,
        ),
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_approve_failed({ app: appName }));
      },
    }),
  );

  const view = $derived.by((): DirectInstallView => {
    if (requestQuery.data) return requestQuery.data;
    if (requestQuery.isError) return { _tag: "failed" };

    return { _tag: "loading" };
  });

  const serverIssues = $derived(
    approveMutation.data?._tag === "config" ? approveMutation.data.issues : [],
  );

  useTitle((titleStore) => {
    titleStore.title = ready
      ? m.apps_install_page_title_named({ app: ready.app.name })
      : m.apps_install_page_title();
  });
</script>

<DirectInstallScreen
  {view}
  workspace={workspaces.current}
  workspaces={workspaces.workspaces}
  backLabel={returnTo.label}
  switchingWorkspace={workspaces.switching}
  pending={approveMutation.isPending || leaving ? "approve" : undefined}
  {serverIssues}
  onswitchworkspace={workspaces.switchTo}
  onkindchange={(next) => {
    kind = next;
    approveMutation.reset();
  }}
  onapprove={(config) => approveMutation.mutate(config)}
  ondecline={() => void goto(returnTo.href)}
  onretry={() => void requestQuery.refetch()}
/>
