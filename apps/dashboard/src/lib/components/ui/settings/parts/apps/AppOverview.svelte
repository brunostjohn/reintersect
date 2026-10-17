<script lang="ts">
  import type { AppDetail } from "./types";
  import Archive from "@lucide/svelte/icons/archive";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { AppLogo } from "$lib/components/apps";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import AppCredentials from "./AppCredentials.svelte";
  import AppIconEditor from "./AppIconEditor.svelte";
  import AppSectionsNav from "./AppSectionsNav.svelte";
  import AppSourceRepository from "./AppSourceRepository.svelte";
  import AppUnavailable from "./AppUnavailable.svelte";
  import ArchiveAppSection from "./ArchiveAppSection.svelte";
  import { DISTRIBUTION_LABELS, HOSTING_LABELS } from "./appLabels";
  import { currentAppVersion } from "./appManifest";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();

  const appQuery = useZeroQuery(() => queries.apps.byId({ appId }));

  const app = $derived(appQuery.stale ? undefined : appQuery.current);
  const appsHref = resolve("/settings/developer/apps");

  const facts = (detail: AppDetail) => {
    const version = currentAppVersion(detail.versions);
    const versionLine = Option.match(version, {
      onNone: () => m.apps_overview_no_versions(),
      onSome: ({ number, status }) =>
        status === "Published"
          ? m.apps_overview_version_live({ number })
          : m.apps_overview_version_preview_only({ number }),
    });

    return m.apps_overview_facts({
      hosting: HOSTING_LABELS[detail.hosting](),
      distribution: DISTRIBUTION_LABELS[detail.distribution](),
      version: versionLine,
    });
  };
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-4 sm:px-10 lg:pt-11">
  <a
    href={appsHref}
    onclick={(event) => navigateWithinSettings(event, appsHref)}
    class="mb-6 inline-flex h-8 items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <ChevronLeft class="size-3.5 shrink-0" aria-hidden="true" />
    {m.apps_title()}
  </a>

  {#if app}
    <header class="mb-8 flex min-w-0 items-center gap-3">
      <AppLogo
        appId={app.id}
        name={app.name}
        iconAssetId={app.iconAssetId}
        iconTransformedAt={app.iconTransformedAt}
        size="header"
      />
      <div class="min-w-0">
        <div class="flex min-w-0 items-center gap-2">
          <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{app.name}</h1>
          <code class="translate-y-[0.07em] truncate font-mono text-[13px] text-muted-foreground">
            {app.slug}
          </code>
        </div>
        <p class="truncate text-[13px] text-muted-foreground sm:text-[13.5px]">{facts(app)}</p>
      </div>
    </header>

    {#if app.archivedAt !== null}
      <p
        class="mb-6 flex items-center gap-2 rounded-xl border border-muted-foreground/20 bg-muted/40 px-4 py-3 text-[13px] text-muted-foreground"
        role="status"
      >
        <Archive class="size-3.5 shrink-0" aria-hidden="true" />
        {m.apps_detail_archived_notice()}
      </p>
    {/if}

    <AppIconEditor {app} />

    <div class="mt-6">
      <AppCredentials {app} />
    </div>

    {#if app.sourceRepository}
      <div class="mt-6">
        <AppSourceRepository {app} repository={app.sourceRepository} />
      </div>
    {/if}

    <div class="mt-6">
      <AppSectionsNav {app} />
    </div>

    <ArchiveAppSection {app} />
  {:else if appQuery.error}
    <AppUnavailable kind="error" onRetry={() => appQuery.refetch()} />
  {:else if appQuery.notFound}
    <AppUnavailable kind="notFound" />
  {:else}
    <div class="space-y-6" role="status" aria-label={m.apps_detail_loading()}>
      <div class="flex items-center gap-3">
        <Skeleton class="size-10 rounded-[20%]" />
        <div class="space-y-2">
          <Skeleton class="h-5 w-40" />
          <Skeleton class="h-3 w-56" />
        </div>
      </div>
      <Skeleton class="h-40 rounded-xl" />
      <Skeleton class="h-72 rounded-xl" />
    </div>
  {/if}
</section>
