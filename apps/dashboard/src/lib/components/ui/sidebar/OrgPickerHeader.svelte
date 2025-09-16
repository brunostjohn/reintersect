<script lang="ts">
  import { Avatar, Button, Dropdown, Sidebar, Skeleton } from "@reintersect/ui";
  import { Check, ChevronsUpDown } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { composerState } from "$lib/components/composer";
  import { eden } from "$lib/backendClient";
  import NewOrgDialog from "./NewOrgDialog.svelte";
  import { auth } from "$lib/authClient";
  import { dev } from "$app/environment";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import { useSession } from "$lib/hooks";
  import { currentOrg, myOrgs } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  //const orgsQuery = eden.organisations.get.createQuery({ params: {} });
  const session = useSession();
  const thisOrg = useZeroQuery(() =>
    currentOrg({
      memberId: $session.data?.member?.id,
      orgId: $session.data?.session?.activeOrganizationId,
      userId: $session.data?.user?.id,
    })
  );

  const myOrgsQuery = useZeroQuery(() =>
    myOrgs({
      memberId: $session.data?.member?.id,
      orgId: $session.data?.session?.activeOrganizationId,
      userId: $session.data?.user?.id,
    })
  );

  let orgDropdownOpen = $state(false);
  const onDone = () => {
    orgDropdownOpen = false;
    goto(resolve("/"));
  };

  const qc = useQueryClient();

  const onPick = async (organizationId: string) => {
    const { error } = await auth.organization.setActive({ organizationId });
    if (error) {
      captureException(error);
      toast.error("Failed to set active organization.", {
        description: dev ? error.message : "Please try again later.",
      });
      return;
    }
    // navigate to the home page
    goto(resolve("/"));

    // mega data nuke
    await qc.invalidateQueries({ queryKey: ["session"] });
    await qc.invalidateQueries({ refetchType: "all" });
  };
</script>

<Sidebar.Header class="desktop:no-drag">
  <Dropdown.Root bind:open={orgDropdownOpen}>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          class="flex flex-row items-center gap-2 p-2"
          variant="ghost"
          disabled={!myOrgsQuery.current}
        >
          {#if thisOrg.hasData && thisOrg.current}
            <Avatar.Root class="size-6 rounded-md">
              <Avatar.Image src={wrapApollo(thisOrg.current?.logo)} alt={thisOrg.current?.name} />
              <Avatar.Fallback class="size-6 rounded-md text-xs">
                {thisOrg.current?.name.slice(0, 2).toUpperCase()}
              </Avatar.Fallback>
            </Avatar.Root>
            <p class="font-medium">{thisOrg.current?.name}</p>
          {:else}
            <img src="https://avatar.vercel.sh/acme" alt="Acme" class="size-6 rounded-md" />
            <Skeleton class="h-4 w-24" />
          {/if}
          <ChevronsUpDown class="text-muted-foreground ml-auto size-4" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content class="w-64">
      {#each myOrgsQuery.current ?? [] as org (org.id)}
        <Dropdown.Item onSelect={() => onPick(org.id)}>
          <Avatar.Root class="size-6 rounded-md">
            <Avatar.Image src={wrapApollo(org.logo)} alt={org.name} />
            <Avatar.Fallback class="size-6 rounded-md text-xs">
              {org.name.slice(0, 2).toUpperCase()}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="font-medium">{org.name}</p>
          {#if org.id === thisOrg.current?.id}
            <Check class="text-muted-foreground ml-auto size-4" />
          {/if}
        </Dropdown.Item>
      {/each}
      <NewOrgDialog {onDone} />
    </Dropdown.Content>
  </Dropdown.Root>

  <div class="mx-2 flex flex-row gap-2">
    <Button
      variant="secondary"
      class="h-fit w-full p-2 !outline-none !ring-0 !ring-transparent"
      onclick={() => (composerState.open = true)}
    >
      New Post
      <span class="text-muted-foreground text-xs">⎇N</span>
    </Button>
    <!-- <Button variant="secondary" class="aspect-square h-full w-auto p-2">
      <Search class="size-4" />
      <span class="sr-only">Search</span>
    </Button> -->
  </div>
</Sidebar.Header>
