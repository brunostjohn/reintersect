<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { AppLogo } from "$lib/components/apps";
  import McpSnippet from "$lib/components/ui/settings/parts/mcp/McpSnippet.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { DISTRIBUTION_LABELS, HOSTING_LABELS } from "./appLabels";
  import CreateAppDialog from "./CreateAppDialog.svelte";

  const FRAME_CLASS = "overflow-hidden rounded-xl border border-muted-foreground/20";
  // i18n-ignore: shell command
  const SCAFFOLD_COMMAND = "npm create reintersect@latest";

  const appsQuery = useZeroQuery(() => queries.apps.mine({}));

  const apps = $derived(appsQuery.current ?? []);
</script>

<SettingsPageShell title={m.apps_title()}>
  {#snippet heading()}
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div class="min-w-0 flex-1 basis-64">
        <h1 class="text-xl font-semibold tracking-[-0.02em]">{m.apps_title()}</h1>
        <p class="mt-1 text-[13px] text-muted-foreground sm:text-[13.5px]">
          {m.apps_description()}
        </p>
      </div>
      <CreateAppDialog />
    </div>
  {/snippet}

  {#if appsQuery.error && apps.length === 0}
    <div class="{FRAME_CLASS} flex min-h-48 flex-col items-center justify-center px-6 text-center">
      <h2 class="text-sm font-medium">{m.apps_list_load_failed()}</h2>
      <p class="mt-1 text-[13px] text-muted-foreground">
        {m.common_feedback_check_connection_then_try_again()}
      </p>
      <Button
        class="mt-4 h-8 rounded-full px-3 text-[13px]"
        variant="outline"
        onclick={() => appsQuery.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if appsQuery.loading}
    <div
      class="{FRAME_CLASS} divide-y divide-muted-foreground/20"
      role="status"
      aria-label={m.apps_list_loading()}
    >
      {#each [0, 1, 2] as row (row)}
        <div class="flex items-center gap-3 px-4 py-3.5">
          <Skeleton class="size-9 rounded-[20%]" />
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-36" />
            <Skeleton class="h-3 w-56" />
          </div>
        </div>
      {/each}
    </div>
  {:else if apps.length === 0}
    <div class="{FRAME_CLASS} px-5 py-8 sm:px-8">
      <h2 class="text-sm font-medium">{m.apps_empty_title()}</h2>
      <p class="mt-1 max-w-md text-[13px] text-muted-foreground">{m.apps_empty_description()}</p>
      <div class="mt-5 max-w-md">
        <McpSnippet code={SCAFFOLD_COMMAND} label={m.apps_empty_copy_command()} />
      </div>
    </div>
  {:else}
    <nav aria-label={m.apps_list_label()} class="{FRAME_CLASS} divide-y divide-muted-foreground/20">
      {#each apps as app (app.id)}
        {@const href = resolve(`/settings/developer/apps/${app.id}`)}
        <a
          {href}
          onclick={(event) => navigateWithinSettings(event, href)}
          class="group flex items-center gap-3 px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(hover:hover)]:hover:bg-muted/50"
        >
          <AppLogo
            appId={app.id}
            name={app.name}
            iconAssetId={app.iconAssetId}
            iconTransformedAt={app.iconTransformedAt}
            size="list"
          />
          <span class="min-w-0 flex-1">
            <span class="flex min-w-0 items-baseline gap-2">
              <span class="truncate text-sm font-medium">{app.name}</span>
              <code class="truncate font-mono text-xs text-muted-foreground">{app.slug}</code>
            </span>
            <span class="mt-px block truncate text-[13px] text-muted-foreground">
              {app.description ??
                m.apps_list_facts({
                  hosting: HOSTING_LABELS[app.hosting](),
                  distribution: DISTRIBUTION_LABELS[app.distribution](),
                })}
            </span>
          </span>
          <ChevronRight
            class="size-3.5 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </a>
      {/each}
    </nav>
    {#if appsQuery.incompleteWithData}
      <p class="mt-2 text-xs text-muted-foreground" role="status">{m.apps_list_refreshing()}</p>
    {/if}
  {/if}
</SettingsPageShell>
