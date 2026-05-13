<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import CreditCard from "@lucide/svelte/icons/credit-card";
  import Mail from "@lucide/svelte/icons/mail";
  import Settings from "@lucide/svelte/icons/settings";
  import User from "@lucide/svelte/icons/user";
  import Users from "@lucide/svelte/icons/users";
  import { queries } from "@reintersect/backend/zero";
  import { Sidebar } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  const isAdminOrOwner = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner",
  );

  const pendingInvitationsQuery = useZeroQuery(() =>
    isAdminOrOwner ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );

  const pendingInvitesCount = $derived(pendingInvitationsQuery.current?.length ?? 0);

  const groups = $derived([
    {
      id: "personal",
      name: "General",
      subsections: [
        {
          name: "Profile",
          icon: User,
          href: "/settings",
          mustExactMatch: true,
        },
      ],
    },
    {
      id: "workspace",
      name: "Workspace",
      subsections: [
        {
          name: "Workspace Profile",
          icon: Users,
          href: "/settings/workspace/profile",
          mustExactMatch: true,
        },
        ...(isAdminOrOwner
          ? ([
              {
                name: "General",
                icon: Settings,
                href: "/settings/workspace",
                mustExactMatch: true,
              },
              {
                name: "Billing",
                href: "/settings/workspace/billing",
                icon: CreditCard,
              },
              {
                name: "Members",
                icon: Users,
                href: "/settings/workspace/members",
                mustExactMatch: false,
              },
              {
                name: "Invites",
                icon: Mail,
                href: "/settings/workspace/invites",
                mustExactMatch: false,
                badge: pendingInvitesCount,
              },
            ] as const)
          : []),
      ],
    },
  ]);
</script>

<Sidebar.Root
  class="h-full desktop:border-none"
  sidebarClass="bg-background desktop:bg-transparent desktop:pt-6 desktop:drag desktop:!border-none desktop:!border-transparent"
>
  <Sidebar.Content class="desktop:drag">
    <button
      type="button"
      onclick={() =>
        page.state.settingsReturnMeToUrl
          ? goto(page.state.settingsReturnMeToUrl)
          : goto(resolve("/"))}
      class="align-center flex items-center gap-1 p-4 pb-2 text-sm text-muted-foreground transition-colors hover:text-primary"
    >
      <ChevronLeft class="size-4" />
      <span>Back to app</span>
    </button>
    {#each groups as group (group.id)}
      <Sidebar.Group>
        {#if "name" in group}
          <Sidebar.GroupLabel class="font-semibold uppercase">{group.name}</Sidebar.GroupLabel>
        {/if}
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each group.subsections as subsection (subsection.name)}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton
                  isActive={subsection.mustExactMatch
                    ? page.url.pathname === subsection.href
                    : page.url.pathname.startsWith(subsection.href)}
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
