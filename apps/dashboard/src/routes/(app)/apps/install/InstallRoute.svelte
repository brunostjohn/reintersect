<script lang="ts">
  import type { AppInstallKind, ConfigObject, InstallLink, InstallView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, keepPreviousData } from "@tanstack/svelte-query";
  import { Effect, Match, Option } from "effect";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { AppInstallsRPCClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { leaveAppForUrl } from "$lib/utils";
  import { ConsentWorkspaces } from "./consentWorkspaces.svelte";
  import InstallConsentScreen from "./InstallConsentScreen.svelte";
  import { originOf } from "./installTarget";

  interface Props {
    link: InstallLink;
  }

  const { link }: Props = $props();

  const auth = useAuthContext();
  const workspaces = new ConsentWorkspaces();

  let kind = $state<AppInstallKind>("workspace");
  let leavingTo = $state<string>();

  const linkPayload = $derived({
    clientId: link.clientId,
    redirectUri: link.redirectUri,
    codeChallenge: link.codeChallenge,
    codeChallengeMethod: link.codeChallengeMethod,
  });

  const requestQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["appInstallRequest", auth.orgId, linkPayload, kind],
      retry: false,
      refetchOnWindowFocus: false,
      placeholderData: keepPreviousData,
      queryFn: () =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client.GetAppInstallRequest({ ...linkPayload, kind }).pipe(
            Effect.map((request): InstallView => ({ _tag: "ready", request })),
            Effect.catchTags({
              AppInstallLinkInvalidError: ({ reason }) =>
                Effect.succeed<InstallView>({ _tag: "invalid", problem: reason }),
              AppNotInstallableError: ({ reason }) =>
                Effect.succeed<InstallView>({
                  _tag: "notInstallable",
                  reason,
                  origin: originOf(link.redirectUri),
                }),
              AppsDisabledError: () => Effect.succeed<InstallView>({ _tag: "unavailable" }),
            }),
          );
        }),
    }),
  );

  const ready = $derived(
    requestQuery.data?._tag === "ready" ? requestQuery.data.request : undefined,
  );
  const appName = $derived(ready?.app.name ?? "");

  const leave = (redirectUrl: string) => {
    leavingTo = originOf(redirectUrl) ?? ready?.redirectOrigin ?? redirectUrl;
    void leaveAppForUrl(redirectUrl);
  };

  const approveMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["appInstallApprove"],
      mutationFn: (config: ConfigObject) =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client
            .ApproveAppInstall({ ...linkPayload, kind, state: link.state, config })
            .pipe(
              Effect.map(({ redirectUrl }) => ({ _tag: "approved" as const, redirectUrl })),
              Effect.catchTags({
                AppInstallConfigInvalidError: ({ issues }) =>
                  Effect.succeed({ _tag: "config" as const, issues }),
                AppInstallLinkInvalidError: () => Effect.succeed({ _tag: "stale" as const }),
                AppNotInstallableError: () => Effect.succeed({ _tag: "stale" as const }),
                AppInstallNotPermittedError: () => Effect.succeed({ _tag: "stale" as const }),
                AppsDisabledError: () => Effect.succeed({ _tag: "stale" as const }),
              }),
            );
        }),
      onSuccess: (outcome) =>
        Match.value(outcome).pipe(
          Match.tag("approved", ({ redirectUrl }) => leave(redirectUrl)),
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

  const declineMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["appInstallDecline"],
      mutationFn: () =>
        Effect.gen(function* () {
          const client = yield* AppInstallsRPCClient;

          return yield* client
            .DenyAppInstall({
              clientId: link.clientId,
              redirectUri: link.redirectUri,
              state: link.state,
            })
            .pipe(
              Effect.map(({ redirectUrl }) => Option.some(redirectUrl)),
              Effect.catchTag("AppInstallLinkInvalidError", () => Effect.succeed(Option.none())),
            );
        }),
      onSuccess: Option.match({ onNone: () => void requestQuery.refetch(), onSome: leave }),
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_cancel_failed());
      },
    }),
  );

  const view = $derived.by((): InstallView => {
    if (leavingTo !== undefined) return { _tag: "leaving", origin: leavingTo };
    if (requestQuery.data) return requestQuery.data;
    if (requestQuery.isError) return { _tag: "failed" };

    return { _tag: "loading" };
  });

  const pending = $derived.by(() => {
    if (approveMutation.isPending) return "approve" as const;
    if (declineMutation.isPending) return "decline" as const;

    return undefined;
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

<InstallConsentScreen
  {view}
  workspace={workspaces.current}
  workspaces={workspaces.workspaces}
  switchingWorkspace={workspaces.switching}
  {pending}
  {serverIssues}
  onswitchworkspace={workspaces.switchTo}
  onkindchange={(next) => {
    kind = next;
    approveMutation.reset();
  }}
  onapprove={(config) => approveMutation.mutate(config)}
  ondecline={() => declineMutation.mutate(undefined)}
  onretry={() => void requestQuery.refetch()}
/>
