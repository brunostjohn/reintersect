<script lang="ts">
  import type { AppConsentAccess } from "$lib/components/apps/types";
  import { m } from "@reintersect/copy/messages";
  import AppAccessGroups from "$lib/components/apps/AppAccessGroups.svelte";
  import { isAppAccessEmpty } from "$lib/components/apps/appAccess";

  interface Props {
    appName: string;
    access: AppConsentAccess;
    blockCatalog?: AppConsentAccess["blocks"];
    emptyLine?: string;
  }

  const { appName, access, blockCatalog, emptyLine }: Props = $props();
</script>

{#if isAppAccessEmpty(access)}
  <p class="rounded-xl border border-dashed px-4 py-3 text-[13px] text-muted-foreground">
    {emptyLine ?? m.apps_install_access_none({ app: appName })}
  </p>
{:else}
  <div class="flex flex-col gap-1 rounded-2xl bg-muted/50 p-1">
    <AppAccessGroups {appName} {access} {blockCatalog} variant="panel" />
  </div>
{/if}
