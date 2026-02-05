<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { ChevronLeft, CreditCard, Settings, User, Users } from "@reintersect/ui/icons";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));

  const isAdminOrOwner = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"
  );

  const groups = $derived([
    {
      id: "personal",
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
          href: "/settings/workspace-profile",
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
