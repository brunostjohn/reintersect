<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { Badge } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";
  import { useCallsFlag } from "$lib/components/calls/useCallsFlag.svelte";
  import { useChatImportFlag } from "$lib/components/chatImport/useChatImportFlag.svelte";
  import CircleListMarks from "$lib/components/connect/CircleListMarks.svelte";
  import { usePassportEligibility } from "$lib/components/passport/data/usePassportEligibility.svelte";
  import { usePublicLinksFlag } from "$lib/components/publicLinks/usePublicLinksFlag.svelte";
  import {
    getSettingsNavigation,
    navigateWithinSettings,
  } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag, useMemberCircles, useOrgPermissions } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import { useSettingsRoutePrefetch } from "$lib/prefetches/settings/useSettingsRoutePrefetch.svelte";
  import { createRouteIntent } from "$lib/prefetches/slotIntent.svelte";

  const agentNoun = useAgentNoun();
  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));

  const pendingInvitationsQuery = useZeroQuery(() =>
    isAdminOrOwner ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );
  const memberCircles = useMemberCircles();

  const pendingInvitesCount = $derived(pendingInvitationsQuery.current?.length ?? 0);

  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const chatImportFlag = useChatImportFlag();
  const callsFlag = useCallsFlag();
  const publicLinksFlag = usePublicLinksFlag();
  const passport = usePassportEligibility(() => true);
  const integrationsFlag = useIntegrationsFlag();

  const settingsGroups = $derived(
    getSettingsNavigation({
      isAdminOrOwner,
      memberCircles: memberCircles.current,
      pendingInvitesCount,
      hasAgentsFeatureFlag: agentsFlag.flagValue,
      hasChatImportFeatureFlag: chatImportFlag.flagValue,
      hasCallsFeatureFlag: callsFlag.flagValue,
      hasPublicLinksFeatureFlag: publicLinksFlag.flagValue,
      hasPassport: passport.eligible,
      hasIntegrationsFeatureFlag: integrationsFlag.enabled,
      agentsLabel: agentNoun.titlePlural,
    }),
  );

  const navIntent = createRouteIntent();

  useSettingsRoutePrefetch(() => ({ href: navIntent.target }));
</script>

<section
  class="mx-auto flex min-h-full max-w-screen-lg flex-col gap-8 px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:px-8 lg:hidden"
>
  <div class="space-y-1">
    <h1 class="text-2xl font-semibold tracking-tight">{m.common_labels_settings()}</h1>
    <p class="text-sm text-muted-foreground">{m.settings_user_index_description()}</p>
  </div>

  <div class="space-y-8">
    {#each settingsGroups as group (group.id)}
      {#if group.subsections.length > 0}
        <nav
          aria-label={m.settings_user_index_group_nav_label({ group: group.name })}
          class="space-y-3"
        >
          <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.name}
          </h2>
          <div class="overflow-hidden rounded-xl border bg-card">
            {#each group.subsections as subsection, index (subsection.id)}
              <a
                href={subsection.mobileHref ?? subsection.href}
                {@attach navIntent.attach(subsection.mobileHref ?? subsection.href)}
                onclick={(event) =>
                  navigateWithinSettings(event, subsection.mobileHref ?? subsection.href)}
                class="flex min-h-14 items-center gap-3 px-4 text-sm font-medium transition-colors [-webkit-tap-highlight-color:transparent] active:bg-muted focus-visible:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 [@media(hover:hover)]:hover:text-foreground"
              >
                {#if subsection.icon}
                  <subsection.icon class="size-4 text-muted-foreground" />
                {:else if subsection.peer}
                  <ConnectPeerLogo
                    id={subsection.peer.id}
                    organizationId={subsection.peer.organizationId}
                    name={subsection.peer.displayName}
                    avatarUrl={subsection.peer.avatarUrl}
                    class="size-4"
                    fallbackClass="text-[7px]"
                  />
                {:else}
                  <span class="flex size-4 items-center justify-center text-sm" aria-hidden="true">
                    {subsection.emoji}
                  </span>
                {/if}
                <span class="flex min-w-0 items-center gap-2">
                  <span class="min-w-0 break-words">{subsection.name}</span>
                  {#if subsection.visibility}
                    <CircleListMarks
                      visibility={subsection.visibility}
                      connection={subsection.connection}
                    />
                  {/if}
                </span>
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
