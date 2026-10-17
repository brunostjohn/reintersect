<script lang="ts">
  import Archive from "@lucide/svelte/icons/archive";
  import CirclePause from "@lucide/svelte/icons/circle-pause";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import ShieldAlert from "@lucide/svelte/icons/shield-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { AppLogo } from "$lib/components/apps";
  import { appReconsentHref } from "$lib/components/apps/reconsentLink";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import IntegrationNotice from "$lib/components/ui/settings/parts/organisation/integrations/IntegrationNotice.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { AppInstallsRPCClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import InstalledAppAccess from "./InstalledAppAccess.svelte";
  import { installedAppAccessOf } from "./installedAppAccess";
  import {
    eventsPausedClause,
    INSTALLED_APPS_HREF,
    installedAppFacts,
    installedAppStateOf,
  } from "./installedAppStatus";
  import UninstallAppDialog from "./UninstallAppDialog.svelte";

  const MESSAGE_CLASS = "rounded-xl border border-muted-foreground/20 px-4 py-3";
  const REVIEW_CLASS =
    "inline-flex h-8 items-center rounded-full bg-brand-600 px-3 text-[13px] font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

  interface Props {
    installId: string;
  }

  const { installId }: Props = $props();

  const installsQuery = useZeroQuery(() => queries.appInstalls.workspace({}));

  const install = $derived(
    (installsQuery.current ?? []).find((candidate) => candidate.id === installId) ?? null,
  );
  const appName = $derived(install?.app?.name ?? "");
  const installState = $derived(install === null ? null : installedAppStateOf(install));
  const access = $derived(
    install === null
      ? null
      : installedAppAccessOf({ scopes: install.scopes, manifest: install.version?.manifest }),
  );

  let uninstallOpen = $state(false);
  let leaving = $state(false);

  const phase = $derived.by(() => {
    if (install !== null) return "ready";
    if (leaving) return "leaving";
    if (installsQuery.error !== undefined) return "error";
    if (installsQuery.complete) return "notFound";

    return "loading";
  });

  const uninstall = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (name: string) {
        const client = yield* AppInstallsRPCClient;

        yield* client.UninstallApp({ installId });

        return name;
      }),
      onSuccess: () => {
        leaving = true;
        gotoWithinSettings(INSTALLED_APPS_HREF);
      },
      onError: (_error: unknown, name: string) => {
        toast.error(m.settings_workspace_integrations_app_uninstall_failed({ appName: name }));
      },
    }),
  );

  useTitle((titleStore) => {
    titleStore.title =
      appName.length === 0
        ? m.settings_workspace_integrations_app_fallback_page_title()
        : m.settings_workspace_integrations_app_page_title({ appName });
  });
</script>

{#snippet heading()}
  <div class="min-w-0">
    {#if install === null}
      <div class="flex items-center gap-4">
        <Skeleton class="hidden size-10 shrink-0 rounded-[20%] @lg/settings:block" />
        <div class="min-w-0 flex-1 space-y-2">
          <Skeleton class="h-5 w-40" />
          <Skeleton class="h-3.5 w-56" />
        </div>
      </div>
    {:else}
      <div class="flex items-center gap-4">
        <AppLogo
          appId={install.appId}
          name={appName}
          iconAssetId={install.app?.iconAssetId ?? null}
          iconTransformedAt={install.app?.iconTransformedAt ?? null}
          size="header"
          class="hidden @lg/settings:flex"
        />
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <AppLogo
              appId={install.appId}
              name={appName}
              iconAssetId={install.app?.iconAssetId ?? null}
              iconTransformedAt={install.app?.iconTransformedAt ?? null}
              class="@lg/settings:hidden"
            />
            <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{appName}</h1>
          </div>
          {#if install.app?.description}
            <p class="mt-1 text-pretty text-[13px] text-muted-foreground">
              {install.app.description}
            </p>
          {/if}
          <p class="mt-1 text-xs text-muted-foreground">{installedAppFacts(install)}</p>
        </div>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet reviewAction()}
  <a href={appReconsentHref(installId)} class={REVIEW_CLASS}>
    {m.settings_workspace_integrations_app_reconsent_action()}
  </a>
{/snippet}

<UninstallAppDialog
  bind:open={uninstallOpen}
  {appName}
  onConfirm={() => {
    uninstallOpen = false;
    uninstall.mutate(appName);
  }}
/>

<SettingsPageShell
  title={m.common_labels_integrations()}
  back={{ href: INSTALLED_APPS_HREF, label: m.common_labels_integrations() }}
  heading={phase === "ready" || phase === "loading" ? heading : undefined}
>
  {#if phase === "error"}
    <div class={MESSAGE_CLASS} role="status">
      <p class="text-[13px] text-muted-foreground">
        {m.settings_workspace_integrations_app_load_failed()}
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-1.5 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => installsQuery.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if phase === "notFound"}
    <p class="{MESSAGE_CLASS} text-[13px] text-muted-foreground" role="status">
      {m.settings_workspace_integrations_app_not_found()}
    </p>
  {:else if phase === "loading"}
    <div class="space-y-4">
      <Skeleton class="h-40 w-full rounded-xl" />
      <Skeleton class="h-28 w-full rounded-xl" />
    </div>
  {:else if install !== null && access !== null}
    <div class="space-y-4">
      {#if installState === "needsReview"}
        <IntegrationNotice
          icon={ShieldAlert}
          tone="warning"
          title={m.settings_workspace_integrations_app_reconsent_title({ appName })}
          body={m.settings_workspace_integrations_app_reconsent_body({ appName })}
          action={reviewAction}
        />
      {:else if installState === "retired"}
        <IntegrationNotice
          icon={Archive}
          title={m.settings_workspace_integrations_app_retired_title()}
          body={m.settings_workspace_integrations_app_retired_body({ appName })}
        />
      {:else if installState === "eventsPaused"}
        <IntegrationNotice
          icon={CirclePause}
          tone="warning"
          title={m.settings_workspace_integrations_app_events_paused_title()}
          body={m.settings_workspace_integrations_app_events_paused_body({
            appName,
            dateClause: eventsPausedClause(install),
          })}
        />
      {/if}

      <InstalledAppAccess {appName} {access} />

      <IntegrationSection title={m.settings_workspace_integrations_app_uninstall_section_title()}>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
          <p class="min-w-0 flex-1 basis-56 text-[13px] leading-snug text-muted-foreground">
            {m.settings_workspace_integrations_app_uninstall_section_description({ appName })}
          </p>
          <Button
            variant="outline"
            size="sm"
            class="ml-auto h-8 shrink-0 rounded-full px-3 text-[13px] text-destructive hover:text-destructive"
            disabled={uninstall.isPending}
            onclick={() => (uninstallOpen = true)}
          >
            {#if uninstall.isPending}
              <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
            {/if}
            {m.settings_workspace_integrations_app_uninstall_action({ appName })}
          </Button>
        </div>
      </IntegrationSection>
    </div>
  {/if}
</SettingsPageShell>
