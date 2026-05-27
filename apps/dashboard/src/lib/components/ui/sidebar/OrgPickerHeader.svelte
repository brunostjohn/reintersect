<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import { queries } from "@reintersect/backend/zero";
  import { Button, cn, Dropdown, Sidebar, Skeleton } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { auth } from "$lib/authClient";
  import { composerState } from "$lib/components/composer";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import OrgAvatarWrapper from "$lib/components/ui/OrgAvatarWrapper.svelte";
  import NewOrgDialog from "$lib/components/ui/sidebar/NewOrgDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { optionOrAlt } from "$lib/hooks/isMac.svelte";
  import { dev, wrapApollo } from "$lib/utils";

  const thisOrg = useZeroQuery(() => queries.orgs.current());

  const myOrgsQuery = useZeroQuery(() => queries.orgs.myOrgs());

  let orgDropdownOpen = $state(false);

  const onDone = () => {
    orgDropdownOpen = false;
    goto(resolve("/"));
  };

  const qc = useQueryClient();

  const pickOrgMutation = createMutation(() => ({
    mutationKey: ["pickOrg"],
    mutationFn: async (organizationId: string) => {
      await auth.organization.setActive({ organizationId, fetchOptions: { throw: true } });
    },
    onSuccess: async () => {
      await goto(resolve("/"));
    },
    onSettled: async () => {
      await qc.refetchQueries({ queryKey: ["authContext"] });
    },
    onError: (error) => {
      captureException(error);
      toast.error("Failed to set active organization.", {
        description: dev ? error.message : "Please try again later.",
      });
    },
  }));

  const onPick = (organizationId: string) => {
    if (pickOrgMutation.isPending || organizationId === thisOrg.current?.id) return;

    pickOrgMutation.mutate(organizationId);
  };

  const sidebar = Sidebar.useSidebar();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const openComposer = () => {
    closeMobileSidebar();
    composerState.openFrom({ entrypoint: "sidebar" });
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
          aria-label="Switch workspace"
          disabled={!myOrgsQuery.current || pickOrgMutation.isPending}
        >
          {#if thisOrg.current}
            <OrgAvatarWrapper
              src={wrapApollo(thisOrg.current?.logo)}
              name={thisOrg.current?.name}
              orgId={thisOrg.current?.id ?? ""}
              class="size-6"
              fallbackClass="text-xs"
            />
            <p class="font-medium">{thisOrg.current?.name}</p>
            {#if pickOrgMutation.isPending}
              <LoaderCircle class=" size-4 animate-spin" />
            {/if}
          {:else}
            <StaggeredShow delay={100}>
              <Skeleton class="size-6" />
              <Skeleton class="h-4 w-24" />
            </StaggeredShow>
          {/if}
          <ChevronsUpDown class="ml-auto size-4 text-muted-foreground" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content class="w-64">
      {#each (myOrgsQuery.current ?? []).toSorted((a, b) => (b?.members?.createdAt ?? 0) - (a?.members?.createdAt ?? 0)) as org (org.id)}
        <Dropdown.Item onSelect={() => onPick(org.id)}>
          <OrgAvatarWrapper
            src={wrapApollo(org.logo)}
            name={org.name}
            orgId={org.id}
            class="size-6"
            fallbackClass="text-xs"
          />
          <p class="font-medium">{org.name}</p>
          {#if org.id === thisOrg.current?.id}
            <Check class="ml-auto size-4 text-muted-foreground" />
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
      onclick={openComposer}
    >
      New Conversation
      <span class="text-xs text-muted-foreground">{optionOrAlt}+N</span>
    </Button>
    <Button
      variant="secondary"
      class={cn("aspect-square h-full w-auto p-2 transition-all", {
        "bg-primary/40 hover:bg-primary/35": page.url.pathname.startsWith("/search"),
      })}
      href="/search"
      onclick={closeMobileSidebar}
    >
      <Search class="size-4" />
      <span class="sr-only">Search</span>
    </Button>
  </div>
</Sidebar.Header>
