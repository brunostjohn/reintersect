<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Settings, User, Users } from "@reintersect/ui/icons";
  // import { CreditCard } from "@reintersect/ui/icons";
  import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
  import { onDestroy, type Component } from "svelte";
  import { General, Members } from "./parts/organisation";
  import { Profile } from "./parts/user";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";
  import { WorkspaceProfile } from "./parts/user";
  // import { Billing } from "./parts/organisation/billing";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));

  const data = $derived({
    user: {
      name: "User",
      subsections: { profile: { name: "Profile", icon: User, component: Profile } },
    },
    workspace: {
      name: "Workspace",
      subsections: {
        profile: { name: "Profile", icon: User, component: WorkspaceProfile },
        ...(meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"
          ? {
              general: { name: "General", icon: Settings, component: General },
              members: { name: "Members", icon: Users, component: Members },
            }
          : {}),
      },
      // Billing: { icon: CreditCard, component: Billing },
    },
  } as Record<
    string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { name: string; subsections: Record<string, { name: string; icon: any; component: Component }> }
  >);

  type Data = typeof data;
  type DataKeys = keyof Data;
  type DataSubsectionKeys = keyof NonNullable<Data[DataKeys]>["subsections"];
  type DataString = `${DataKeys}.${DataSubsectionKeys}`;

  const allPossibleKeys = $derived(
    Object.keys(data).flatMap((key) =>
      Object.keys(data[key].subsections).map((subsection) => `${key}.${subsection}`)
    )
  );

  const activeTab = $derived(
    useQueryState(
      "settingsView",
      parseAsStringLiteral<DataString>(allPossibleKeys as DataString[])
        .withDefault("user.profile")
        .withOptions({
          throttleMs: 1000,
        })
    )
  );

  onDestroy(() => {
    activeTab.current = "user.profile";
  });

  const ActiveTabComponent = $derived(
    data[activeTab.current?.split(".")[0] as DataKeys]?.subsections[
      activeTab.current?.split(".")[1] as DataSubsectionKeys
    ]?.component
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
    <div class="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
      <ActiveTabComponent />
    </div>
  </main>
</Sidebar.Provider>
