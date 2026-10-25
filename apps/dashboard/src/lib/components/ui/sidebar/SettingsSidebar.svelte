<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto, preloadData } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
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
  import { DOCKED_SIDEBAR_CLASS } from "$lib/components/ui/sidebar/pane";
  import SidebarLinkMenu from "$lib/components/ui/sidebar/SidebarLinkMenu.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag, useMemberCircles, useOrgPermissions } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import { useSettingsRoutePrefetch } from "$lib/prefetches/settings/useSettingsRoutePrefetch.svelte";
  import { createRouteIntent } from "$lib/prefetches/slotIntent.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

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

  let returnPreloadArmed = $state(true);

  const returnUrl = $derived(page.state.settingsReturnMeToUrl || resolve("/"));

  const preloadReturn = () => {
    const target = new URL(returnUrl, page.url);
    const alreadyThere =
      `${target.pathname}${target.search}` === `${page.url.pathname}${page.url.search}`;

    if (!returnPreloadArmed || alreadyThere) return;

    returnPreloadArmed = false;
    void preloadData(returnUrl);
  };

  const rearmReturnPreload = () => {
    returnPreloadArmed = true;
  };

  const returnIntent = usePrefetchIntent(preloadReturn);
  const navIntent = createRouteIntent();

  useSettingsRoutePrefetch(() => ({ href: navIntent.target }));

  const isSubsectionActive = (
    href: string,
    mobileHref: string | undefined,
    mustExactMatch = false,
  ) => {
    const paths = mobileHref ? [href, mobileHref] : [href];

    if (mustExactMatch) return paths.includes(page.url.pathname);
    return paths.some(
      (path) => page.url.pathname === path || page.url.pathname.startsWith(`${path}/`),
    );
  };
</script>

<Sidebar.Root collapsible="none" class={DOCKED_SIDEBAR_CLASS}>
  <Sidebar.Content>
    <button
      type="button"
      onclick={() => goto(returnUrl)}
      {@attach returnIntent.attach}
      onpointerleave={rearmReturnPreload}
      onblur={rearmReturnPreload}
      class="align-center flex items-center gap-1 p-4 pb-2 text-sm text-muted-foreground transition-colors hover:text-primary"
    >
      <ChevronLeft class="size-4" />
      <span>{m.common_actions_back_to_app()}</span>
    </button>
    {#each settingsGroups as group (group.id)}
      <Sidebar.Group>
        {#if "name" in group}
          <Sidebar.GroupLabel class="font-semibold uppercase">{group.name}</Sidebar.GroupLabel>
        {/if}
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each group.subsections as subsection (subsection.id)}
              <SidebarLinkMenu href={subsection.href}>
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton
                    isActive={isSubsectionActive(
                      subsection.href,
                      subsection.mobileHref,
                      subsection.mustExactMatch,
                    )}
                    class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
                  >
                    {#snippet child({ props: _props })}
                      <a
                        {..._props}
                        href={subsection.href}
                        onclick={(event) => navigateWithinSettings(event, subsection.href)}
                        {@attach navIntent.attach(subsection.href)}
                      >
                        {#if subsection.icon}
                          <subsection.icon />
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
                          <span
                            class="flex size-4 items-center justify-center text-sm"
                            aria-hidden="true"
                          >
                            {subsection.emoji}
                          </span>
                        {/if}
                        <span class="min-w-0 truncate">{subsection.name}</span>
                        {#if subsection.visibility}
                          <CircleListMarks
                            visibility={subsection.visibility}
                            connection={subsection.connection}
                          />
                        {/if}
                        {#if "badge" in subsection && subsection.badge}
                          <Sidebar.MenuBadge>{subsection.badge}</Sidebar.MenuBadge>
                        {/if}
                      </a>
                    {/snippet}
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              </SidebarLinkMenu>
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    {/each}
  </Sidebar.Content>
</Sidebar.Root>
