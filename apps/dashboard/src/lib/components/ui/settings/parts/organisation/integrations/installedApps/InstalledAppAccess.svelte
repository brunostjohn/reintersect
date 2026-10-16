<script lang="ts">
  import type { AppAccessListing } from "$lib/components/apps/types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import AppAccessGroups from "$lib/components/apps/AppAccessGroups.svelte";
  import { isAppAccessEmpty } from "$lib/components/apps/appAccess";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";

  interface Props {
    appName: string;
    access: Option.Option<AppAccessListing>;
  }

  const { appName, access }: Props = $props();

  const readable = $derived(Option.getOrNull(access));
</script>

<IntegrationSection
  title={m.common_labels_access()}
  description={m.settings_workspace_integrations_app_access_description({ appName })}
>
  {#if readable === null}
    <p class="px-4 py-3 text-[13px] leading-snug text-destructive" role="alert">
      {m.apps_installed_access_unreadable({ app: appName })}
    </p>
  {:else if isAppAccessEmpty(readable)}
    <p class="px-4 py-3 text-[13px] leading-snug text-muted-foreground">
      {m.settings_workspace_integrations_app_access_empty({ appName })}
    </p>
  {:else}
    <div class="divide-y divide-muted-foreground/20">
      <AppAccessGroups {appName} access={readable} variant="section" />
    </div>
  {/if}
</IntegrationSection>
