<script lang="ts">
  import { auth } from "$lib/authClient";
  import { Sidebar, Dropdown, cn } from "@reintersect/ui";
  import { Building, Check, ChevronUp, PlusCircle } from "@reintersect/ui/icons";

  let open = $state(false);

  const sessionStore = auth.useSession();
  const { data: session } = $derived($sessionStore);

  const orgStore = auth.useListOrganizations();
  const { data: orgs } = $derived($orgStore);

  const activeOrgStore = auth.useActiveOrganization();
  const { data: activeOrg } = $derived($activeOrgStore);

  auth.organization.setActive();
</script>

<Sidebar.Footer style="app-region: no-drag;">
  <Sidebar.Menu>
    <Sidebar.MenuItem>
      <Dropdown.Root bind:open>
        <Dropdown.Trigger>
          {#snippet child({ props })}
            <Sidebar.MenuButton
              {...props}
              class="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground h-14"
            >
              {#if activeOrg?.logo}
                <img
                  src="https://media.licdn.com/dms/image/v2/D4D0BAQF92CrHowE-Xg/company-logo_200_200/company-logo_200_200/0/1738131535736/earlybird_venture_capital_logo?e=1747267200&v=beta&t=PJugs93WtmLHbWr0zTe62s8LtyTnosxlhhbeHlC6Hvk"
                  alt="earlybird logo"
                  class="aspect-square h-10 rounded-sm"
                />
              {:else}
                <div
                  class="bg-muted align-center flex h-10 w-10 items-center justify-center rounded-sm"
                >
                  <Building class="text-muted-foreground h-6 w-6" />
                </div>
              {/if}
              <p class="font-semibold">{activeOrg?.name}</p>
              <ChevronUp class={cn("ml-auto transition-all", open ? "rotate-180" : "")} />
            </Sidebar.MenuButton>
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content side="top" class="w-[--bits-dropdown-menu-anchor-width]">
          {#each orgs ?? [] as org}
            <Dropdown.Item>
              {#if org.logo}
                <img
                  src="https://media.licdn.com/dms/image/v2/D4D0BAQF92CrHowE-Xg/company-logo_200_200/company-logo_200_200/0/1738131535736/earlybird_venture_capital_logo?e=1747267200&v=beta&t=PJugs93WtmLHbWr0zTe62s8LtyTnosxlhhbeHlC6Hvk"
                  alt="earlybird logo"
                  class="aspect-square h-10 rounded-sm"
                />
              {:else}
                <div
                  class="bg-muted align-center flex h-10 w-10 items-center justify-center rounded-sm"
                >
                  <Building class="text-muted-foreground h-6 w-6" />
                </div>
              {/if}
              <p class="font-semibold">{org.name}</p>
              {#if org.id === activeOrg?.id}
                <Check class="ml-auto" />
              {/if}
            </Dropdown.Item>
          {/each}
          <Dropdown.Separator />
          <Dropdown.Item class="h-14">
            <div
              class="align-center bg-muted flex aspect-square h-10 items-center justify-center rounded-sm"
            >
              <PlusCircle class="" />
            </div>
            <p>Add a workspace</p>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Root>
    </Sidebar.MenuItem>
  </Sidebar.Menu>
</Sidebar.Footer>
