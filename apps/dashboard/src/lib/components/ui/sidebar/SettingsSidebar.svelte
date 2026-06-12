<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getSettingsNavigation } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";

  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));

  const pendingInvitationsQuery = useZeroQuery(() =>
    isAdminOrOwner ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );

  const pendingInvitesCount = $derived(pendingInvitationsQuery.current?.length ?? 0);

  const settingsGroups = $derived(getSettingsNavigation({ isAdminOrOwner, pendingInvitesCount }));

  const isSubsectionActive = (
    href: string,
    mobileHref: string | undefined,
    mustExactMatch = false,
  ) => {
    const paths = mobileHref ? [href, mobileHref] : [href];

    if (mustExactMatch) return paths.includes(page.url.pathname);
    return paths.some((path) => page.url.pathname.startsWith(path));
  };
</script>

<Sidebar.Root
  class="h-full desktop:border-none"
  sidebarClass="bg-background desktop:bg-transparent desktop:lg:pt-8 desktop:drag desktop:not-selectable desktop:!border-none desktop:!border-transparent"
>
  <Sidebar.Content class="desktop:drag">
    <button
      type="button"
      onclick={() =>
        page.state.settingsReturnMeToUrl
          ? goto(page.state.settingsReturnMeToUrl)
          : goto(resolve("/"))}
      class="align-center flex items-center gap-1 p-4 pb-2 text-sm text-muted-foreground transition-colors hover:text-primary desktop:no-drag"
    >
      <ChevronLeft class="size-4" />
      <span>Back to app</span>
    </button>
    {#each settingsGroups as group (group.id)}
      <Sidebar.Group>
        {#if "name" in group}
          <Sidebar.GroupLabel class="font-semibold uppercase">{group.name}</Sidebar.GroupLabel>
        {/if}
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each group.subsections as subsection (subsection.id)}
              <Sidebar.MenuItem class="desktop:no-drag">
                <Sidebar.MenuButton
                  isActive={isSubsectionActive(
                    subsection.href,
                    subsection.mobileHref,
                    subsection.mustExactMatch,
                  )}
                  class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
                >
                  {#snippet child({ props })}
                    <a href={subsection.href} {...props}>
                      <subsection.icon />
                      <span>{subsection.name}</span>
                      {#if "badge" in subsection && subsection.badge}
                        <Sidebar.MenuBadge>{subsection.badge}</Sidebar.MenuBadge>
                      {/if}
                    </a>
                  {/snippet}
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    {/each}
  </Sidebar.Content>
</Sidebar.Root>
