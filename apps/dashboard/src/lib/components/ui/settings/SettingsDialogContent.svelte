<script lang="ts">
  import Mail from "@lucide/svelte/icons/mail";
  import Settings from "@lucide/svelte/icons/settings";
  import User from "@lucide/svelte/icons/user";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
  import { type Component, onDestroy } from "svelte";
  import { General, Invites, Members } from "$lib/components/ui/settings/parts/organisation";
  import { Profile, WorkspaceProfile } from "$lib/components/ui/settings/parts/user";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";

  // import { Billing } from "./parts/organisation/billing";

  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const pendingInvitationsQuery = useZeroQuery(() =>
    isAdminOrOwner ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );

  const pendingInvitesCount = $derived(pendingInvitationsQuery.current?.length ?? 0);

  type SettingsItem = {
    name: string;
    icon: Component;
    component: Component;
    badge?: number;
  };

  const data = $derived({
    user: {
      name: m.common_labels_user(),
      subsections: { profile: { name: m.common_labels_profile(), icon: User, component: Profile } },
    },
    workspace: {
      name: m.common_labels_workspace(),
      subsections: {
        profile: { name: m.common_labels_profile(), icon: User, component: WorkspaceProfile },
        ...(isAdminOrOwner
          ? {
              general: { name: m.common_labels_general(), icon: Settings, component: General },
              members: { name: m.common_labels_members(), icon: Users, component: Members },
              invites: {
                name: m.common_labels_invites(),
                icon: Mail,
                component: Invites,
                badge: pendingInvitesCount,
              },
            }
          : {}),
      },
      // Billing: { icon: CreditCard, component: Billing },
    },
  } as Record<string, { name: string; subsections: Record<string, SettingsItem> }>);

  type Data = typeof data;
  type DataKeys = keyof Data;
  type DataSubsectionKeys = keyof NonNullable<Data[DataKeys]>["subsections"];
  type DataString = `${DataKeys}.${DataSubsectionKeys}`;

  const allPossibleKeys = $derived(
    Object.keys(data).flatMap((key) =>
      Object.keys(data[key].subsections).map((subsection) => `${key}.${subsection}`),
    ),
  );

  const activeTab = $derived(
    useQueryState(
      "settingsView",
      parseAsStringLiteral<DataString>(allPossibleKeys as DataString[])
        .withDefault("user.profile")
        .withOptions({
          throttleMs: 1000,
        }),
    ),
  );

  onDestroy(() => {
    activeTab.current = "user.profile";
  });

  const ActiveTabComponent = $derived(
    data[activeTab.current?.split(".")[0] as DataKeys]?.subsections[
      activeTab.current?.split(".")[1] as DataSubsectionKeys
    ]?.component,
  );
</script>

<Sidebar.Provider class="items-start">
  <Sidebar.Root collapsible="none" class="hidden md:flex">
    <Sidebar.Content>
      {#each Object.entries(data) as [keySection, value] (keySection)}
        <Sidebar.Group>
          <Sidebar.GroupLabel class="font-semibold uppercase">{value.name}</Sidebar.GroupLabel>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {#each Object.entries(value.subsections) as [keySubsection, item] (keySubsection)}
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton
                    isActive={activeTab.current === `${keySection}.${keySubsection}`}
                    onclick={() => (activeTab.current = `${keySection}.${keySubsection}`)}
                  >
                    {#snippet child({ props })}
                      <a {...props}>
                        <item.icon />
                        <span>{item.name}</span>
                        {#if item.badge}
                          <Sidebar.MenuBadge>{item.badge}</Sidebar.MenuBadge>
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
  <main class="flex h-full flex-1 flex-col overflow-hidden">
    <div class="flex flex-1 flex-col gap-4 overflow-y-auto p-4"><ActiveTabComponent /></div>
  </main>
</Sidebar.Provider>
