<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { Badge } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import {
    getSettingsNavigation,
    navigateWithinSettings,
  } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag, useIsDesktop, useManagedCircles, useOrgPermissions } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const isDesktop = useIsDesktop();
  const agentNoun = useAgentNoun();
  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));

  const pendingInvitationsQuery = useZeroQuery(() =>
    isAdminOrOwner ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );
  const managedCircles = useManagedCircles();

  const pendingInvitesCount = $derived(pendingInvitationsQuery.current?.length ?? 0);

  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const settingsGroups = $derived(
    getSettingsNavigation({
      isAdminOrOwner,
      isDesktop: isDesktop.current,
      managedCircles: managedCircles.current,
      pendingInvitesCount,
      hasAgentsFeatureFlag: agentsFlag.flagValue,
      agentsLabel: agentNoun.titlePlural,
    }),
  );
</script>

<section class="mx-auto flex h-full max-w-screen-lg flex-col gap-8 px-4 py-6 sm:px-8 lg:hidden">
  <div class="space-y-1">
    <h1 class="text-2xl font-semibold tracking-tight">Settings</h1>
    <p class="text-sm text-muted-foreground">Choose what you want to manage.</p>
  </div>

  <div class="space-y-8">
    {#each settingsGroups as group (group.id)}
      {#if group.subsections.length > 0}
        <nav aria-label={`${group.name} settings`} class="space-y-3">
          <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.name}
          </h2>
          <div class="overflow-hidden rounded-xl border bg-card">
            {#each group.subsections as subsection, index (subsection.id)}
              <a
                href={subsection.mobileHref ?? subsection.href}
                onclick={(event) =>
                  navigateWithinSettings(event, subsection.mobileHref ?? subsection.href)}
                class="flex min-h-14 items-center gap-3 px-4 text-sm font-medium transition-colors [-webkit-tap-highlight-color:transparent] active:bg-muted focus-visible:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 [@media(hover:hover)]:hover:text-foreground"
              >
                {#if subsection.icon}
                  <subsection.icon class="size-4 text-muted-foreground" />
                {:else}
                  <span class="flex size-4 items-center justify-center text-sm" aria-hidden="true">
                    {subsection.emoji}
                  </span>
                {/if}
                <span>{subsection.name}</span>
                {#if subsection.badge}
                  <Badge variant="secondary" class="ml-auto">{subsection.badge}</Badge>
                {:else}
                  <ChevronRight class="ml-auto size-4 text-muted-foreground" />
                {/if}
              </a>
              {#if index < group.subsections.length - 1}
                <div class="border-t border-border/70"></div>
              {/if}
            {/each}
          </div>
        </nav>
      {/if}
    {/each}
  </div>
</section>
