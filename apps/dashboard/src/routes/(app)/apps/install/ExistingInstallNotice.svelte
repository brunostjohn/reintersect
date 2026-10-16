<script lang="ts">
  import type { AppInstallKind, AppInstallRequest } from "./types";
  import Info from "@lucide/svelte/icons/info";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import { reconsentSearchOf } from "$lib/components/apps/reconsentLink";

  interface Props {
    appName: string;
    kind: AppInstallKind;
    existing: NonNullable<AppInstallRequest["existing"]>;
  }

  const { appName, kind, existing }: Props = $props();

  const line = $derived.by(() => {
    if (existing.status === "awaitingReconsent") {
      return m.apps_install_existing_reconsent({ app: appName });
    }
    if (kind === "dev") {
      return m.apps_install_existing_dev_active({ app: appName, version: existing.versionNumber });
    }

    return m.apps_install_existing_active({ app: appName, version: existing.versionNumber });
  });
</script>

<div class="flex gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-[13px]" role="status">
  <span class="flex h-[1lh] shrink-0 items-center">
    <Info class="size-4 text-muted-foreground" aria-hidden="true" />
  </span>
  <p class="text-pretty">
    {line}
    {#if existing.status === "awaitingReconsent" && kind === "workspace"}
      <a
        href="{resolve('/(app)/apps/install')}?{reconsentSearchOf(existing.installId)}"
        class="font-medium underline underline-offset-4 hover:text-foreground/80"
      >
        {m.apps_install_existing_reconsent_link()}
      </a>
    {/if}
  </p>
</div>
