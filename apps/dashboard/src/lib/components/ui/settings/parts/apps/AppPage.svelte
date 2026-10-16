<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AppDetail } from "./types";
  import Archive from "@lucide/svelte/icons/archive";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import AppUnavailable from "./AppUnavailable.svelte";

  interface Props {
    appId: string;
    title: string;
    description?: string;
    children: Snippet<[AppDetail]>;
  }

  const { appId, title, description, children }: Props = $props();

  const appQuery = useZeroQuery(() => queries.apps.byId({ appId }));

  const app = $derived(appQuery.stale ? undefined : appQuery.current);
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-4 sm:px-10 lg:pt-11">
  <a
    href={resolve(`/settings/developer/apps/${appId}`)}
    onclick={(event) => navigateWithinSettings(event, event.currentTarget.pathname)}
    class="mb-6 inline-flex h-8 max-w-full items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <ChevronLeft class="size-3.5 shrink-0" aria-hidden="true" />
    {#if app}
      <span class="truncate">{app.name}</span>
    {:else}
      <span class="truncate">{m.apps_detail_back_to_app()}</span>
    {/if}
  </a>

  <header class="mb-6">
    <div class="min-w-0">
      <h1 class="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
      {#if description}
        <p class="mt-1.5 text-[13px] text-muted-foreground sm:text-[13.5px]">{description}</p>
      {/if}
    </div>
  </header>

  {#if app}
    {#if app.archivedAt !== null}
      <p
        class="mb-4 flex items-center gap-2 rounded-xl border border-muted-foreground/20 bg-muted/40 px-4 py-3 text-[13px] text-muted-foreground"
        role="status"
      >
        <Archive class="size-3.5 shrink-0" aria-hidden="true" />
        {m.apps_detail_archived_notice()}
      </p>
    {/if}
    {@render children(app)}
  {:else if appQuery.error}
    <AppUnavailable kind="error" onRetry={() => appQuery.refetch()} />
  {:else if appQuery.notFound}
    <AppUnavailable kind="notFound" />
  {:else}
    <div
      class="space-y-3 rounded-xl border border-muted-foreground/20 p-4"
      role="status"
      aria-label={m.apps_detail_loading()}
    >
      <Skeleton class="h-4 w-40" />
      <Skeleton class="h-3 w-64" />
      <Skeleton class="h-3 w-52" />
    </div>
  {/if}
</section>
