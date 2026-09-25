<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import type { WorkspaceIntegrationCircleLinkRow } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { describeLinks } from "$lib/components/ui/settings/parts/integrations";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { providerParam } from "./definitions";

  const SKELETON_ROWS = [0, 1];

  interface Props {
    provider: IntegrationProviderValue;
    name: string;
    links: readonly WorkspaceIntegrationCircleLinkRow[];
    loading: boolean;
  }

  const { provider, name, links, loading }: Props = $props();

  const circles = $derived([
    ...new Map(
      links.flatMap((link) => (link.team ? [[link.team.id, link.team] as const] : [])),
    ).values(),
  ]);
  const rows = $derived(
    circles
      .map((circle) => ({
        circle,
        href: `/settings/circle/${circle.slug}/integrations/${providerParam(provider)}`,
        detail: describeLinks(
          provider,
          links.filter((link) => link.teamId === circle.id),
        ),
      }))
      .sort((first, second) => first.circle.name.localeCompare(second.circle.name)),
  );
</script>

{#if loading}
  <ul class="divide-y divide-muted-foreground/20">
    {#each SKELETON_ROWS as row (row)}
      <li class="flex items-center gap-3 px-4 py-3">
        <Skeleton class="size-5 shrink-0 rounded-full" />
        <div class="min-w-0 flex-1 space-y-1.5">
          <Skeleton class="h-3.5 w-28" />
          <Skeleton class="h-3 w-44" />
        </div>
      </li>
    {/each}
  </ul>
{:else if rows.length === 0}
  <p class="px-4 py-3 text-[13px] text-muted-foreground" role="status">
    {m.settings_workspace_integrations_usage_empty({ name })}
  </p>
{:else}
  <ul class="divide-y divide-muted-foreground/20">
    {#each rows as row (row.circle.id)}
      <li>
        <a
          href={row.href}
          onclick={(event) => navigateWithinSettings(event, row.href)}
          class="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span class="w-5 shrink-0 text-center text-sm leading-none" aria-hidden="true">
            {row.circle.emoji}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-medium leading-tight">
              {row.circle.name}
            </span>
            <span class="mt-0.5 block truncate text-[13px] leading-tight text-muted-foreground">
              {row.detail}
            </span>
          </span>
          <ChevronRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </a>
      </li>
    {/each}
  </ul>
{/if}
