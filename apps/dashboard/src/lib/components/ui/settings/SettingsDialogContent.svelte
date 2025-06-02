<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Settings, User, Users, CreditCard } from "@reintersect/ui/icons";
  import { createQuery } from "@tanstack/svelte-query";
  import { General, Members } from "./parts/organisation";
  import { Profile } from "./parts/user";
  import { auth } from "$lib/authClient";
  import { Billing } from "./parts/organisation/billing";

  const hasPermissionQuery = createQuery({
    queryKey: ["hasPermission", "session"],
    queryFn: async () => {
      const { data } = await auth.organization.hasPermission({
        permission: {
          organization: ["update"],
        },
      });

      return data?.success ?? false;
    },
  });

  const data = $derived({
    User: { Profile: { icon: User, component: Profile } },
    ...($hasPermissionQuery.data
      ? {
          Workspace: {
            General: { icon: Settings, component: General },
            Members: { icon: Users, component: Members },
            Billing: { icon: CreditCard, component: Billing },
          },
        }
      : {}),
  } as const);

  let activeTab = $state("User.Profile");
  const ActiveTabComponent = $derived(
    data[activeTab.split(".")[0]][activeTab.split(".")[1]].component
  );
</script>

<Sidebar.Provider class="items-start">
  <Sidebar.Root collapsible="none" class="hidden md:flex">
    <Sidebar.Content>
      {#each Object.entries(data) as [keyParent, value]}
        <Sidebar.Group>
          <Sidebar.GroupLabel class="font-semibold uppercase">{keyParent}</Sidebar.GroupLabel>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {#each Object.entries(value) as [key, item]}
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton
                    isActive={activeTab === `${keyParent}.${key}`}
                    onclick={() => (activeTab = `${keyParent}.${key}`)}
                  >
                    {#snippet child({ props })}
                      <a href="##" {...props}>
                        <item.icon />
                        <span>{key}</span>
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
