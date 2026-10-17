<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { AppLogo } from "$lib/components/apps";
  import { ConnectionsSkeleton } from "$lib/components/ui/settings/parts/connections";
  import {
    IntegrationDirectoryRow,
    IntegrationSection,
  } from "$lib/components/ui/settings/parts/integrations";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    installedAppHref,
    installedAppRowDetail,
    installedAppStateOf,
  } from "./installedAppStatus";

  const MESSAGE_CLASS = "px-4 py-3 text-[13px] leading-snug text-muted-foreground";

  const installsQuery = useZeroQuery(() => queries.appInstalls.workspace({}));

  const installs = $derived(installsQuery.current ?? []);
</script>

<IntegrationSection
  title={m.common_labels_apps()}
  description={m.settings_workspace_integrations_apps_description()}
>
  {#if installsQuery.error !== undefined && installs.length === 0}
    <div class={MESSAGE_CLASS} role="status">
      <p>{m.settings_workspace_integrations_apps_load_failed()}</p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-1.5 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => installsQuery.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if installsQuery.loading}
    <ConnectionsSkeleton rows={2} />
  {:else if installs.length === 0}
    <p class={MESSAGE_CLASS}>{m.settings_workspace_integrations_apps_empty()}</p>
  {:else}
    <div class="divide-y divide-muted-foreground/20">
      {#each installs as install (install.id)}
        {@const name = install.app?.name ?? ""}
        {@const href = installedAppHref(install.id)}
        <IntegrationDirectoryRow
          {href}
          onclick={(event) => navigateWithinSettings(event, href)}
          title={name}
          detail={installedAppRowDetail(install)}
          tone={installedAppStateOf(install) === "needsReview" ? "warning" : "neutral"}
        >
          {#snippet leading()}
            <AppLogo
              appId={install.appId}
              {name}
              iconAssetId={install.app?.iconAssetId ?? null}
              iconTransformedAt={install.app?.iconTransformedAt ?? null}
            />
          {/snippet}
        </IntegrationDirectoryRow>
      {/each}
    </div>
  {/if}
</IntegrationSection>
