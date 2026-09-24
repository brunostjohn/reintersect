<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import SquarePen from "@lucide/svelte/icons/square-pen";
  import {
    Button,
    cn,
    Dropdown,
    IsTabletOrBelow,
    Sidebar,
    Skeleton,
    Tooltip,
  } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { captureException } from "@sentry/sveltekit";
  import { formatForDisplay } from "@tanstack/svelte-hotkeys";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { composerState } from "$lib/components/composer";
  import { paletteState } from "$lib/components/palette/paletteState.svelte";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import OrgAvatarWrapper from "$lib/components/ui/OrgAvatarWrapper.svelte";
  import NewOrgDialog from "$lib/components/ui/sidebar/NewOrgDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useActiveCircle } from "$lib/stores/activeCircle.svelte";
  import { dev, wrapApollo } from "$lib/utils";

  const thisOrg = useZeroQuery(() => queries.orgs.current());

  const myOrgsQuery = useZeroQuery(() => queries.orgs.myOrgs());
  const hasUnreadInOtherWorkspace = $derived(
    myOrgsQuery.current?.some(
      (org) => org.id !== thisOrg.current?.id && (org.members?.notifications.length ?? 0) > 0,
    ) ?? false,
  );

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
        description: dev ? error.message : "Try again.",
      });
    },
  }));

  const onPick = (organizationId: string) => {
    if (pickOrgMutation.isPending || organizationId === thisOrg.current?.id) return;

    pickOrgMutation.mutate(organizationId);
  };

  const sidebar = Sidebar.useSidebar();
  const isTabletOrBelow = new IsTabletOrBelow();
  const activeCircle = useActiveCircle();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const openComposer = () => {
    closeMobileSidebar();
    composerState.openFrom({
      circleId: activeCircle.circleId ?? undefined,
      entrypoint: "sidebar",
    });
  };

  const openPalette = () => {
    closeMobileSidebar();
    paletteState.openFrom({ entrypoint: "sidebar" });
  };
</script>

<Sidebar.Header class="desktop:pt-8 desktop:lg:pt-0">
  <div class={cn(isTabletOrBelow.current ? "flex items-center gap-2" : "contents")}>
    <div class={cn(isTabletOrBelow.current ? "min-w-0 flex-1" : "contents")}>
      <Dropdown.Root bind:open={orgDropdownOpen}>
        <Dropdown.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              class={cn("flex flex-row items-center gap-2 p-2 desktop:hover:bg-muted-foreground/25", isTabletOrBelow.current && "w-full")}
              variant="ghost"
              aria-label="Switch workspace"
              disabled={!myOrgsQuery.current || pickOrgMutation.isPending}
            >
              {#if thisOrg.current}
                <div class="relative">
                  <OrgAvatarWrapper
                    src={wrapApollo(thisOrg.current?.logo)}
                    srcset={buildAvatarSrcset({
                      image: thisOrg.current?.logo,
                      imageTransformedAt: thisOrg.current?.imageTransformedAt,
                    })}
                    sizes="24px"
                    name={thisOrg.current?.name}
                    orgId={thisOrg.current?.id ?? ""}
                    class="size-6"
                    fallbackClass="text-xs"
                  />
                  {#if hasUnreadInOtherWorkspace}
                    <span
                      class="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-destructive ring-1 ring-border"
                    >
                      <span class="sr-only">Unread notifications in another workspace</span>
                    </span>
                  {/if}
                </div>
                <p class={cn("font-medium", isTabletOrBelow.current && "truncate")}>
                  {thisOrg.current?.name}
                </p>
                {#if pickOrgMutation.isPending}
                  <LoaderCircle class=" size-4 animate-spin" />
                {/if}
              {:else}
                <StaggeredShow delay={100}>
                  <Skeleton class="size-6" />
                  <Skeleton class="h-4 w-24" />
                </StaggeredShow>
              {/if}
              <ChevronsUpDown
                class={cn(
                  "ml-auto size-4 text-muted-foreground",
                  isTabletOrBelow.current && "shrink-0",
                )}
              />
            </Button>
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content
          class="max-h-[var(--bits-dropdown-menu-content-available-height)] w-64 overflow-y-auto overscroll-contain"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {#each (myOrgsQuery.current ?? []).toSorted((a, b) => (b?.members?.createdAt ?? 0) - (a?.members?.createdAt ?? 0)) as org (org.id)}
            <Dropdown.Item class="gap-2" onSelect={() => onPick(org.id)}>
              <OrgAvatarWrapper
                src={wrapApollo(org.logo)}
                srcset={buildAvatarSrcset({
                  image: org.logo,
                  imageTransformedAt: org.imageTransformedAt,
                })}
                sizes="24px"
                name={org.name}
                orgId={org.id}
                class="size-6"
                fallbackClass="text-xs"
              />
              <p class="font-medium">{org.name}</p>
              {#if org.id === thisOrg.current?.id}
                <Check class="ml-auto size-4 text-muted-foreground" />
              {:else if (org.members?.notifications.length ?? 0) > 0}
                <span class="ml-auto size-2.5 rounded-full bg-destructive">
                  <span class="sr-only">Unread notifications</span>
                </span>
              {/if}
            </Dropdown.Item>
          {/each}
          <NewOrgDialog {onDone} />
        </Dropdown.Content>
      </Dropdown.Root>
    </div>

    {#if isTabletOrBelow.current}
      <Button
        variant="ghost"
        class="aspect-square size-10 shrink-0 p-2"
        aria-label="Search"
        onclick={openPalette}
      >
        <Search class="size-4" />
      </Button>
    {/if}
  </div>

  {#if !isTabletOrBelow.current}
    <div class="flex flex-row gap-2 pl-[6px] pr-2">
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="secondary"
              class="size-9 shrink-0 p-0 !outline-none !ring-0 !ring-transparent desktop:bg-muted-foreground/25"
              aria-label="New Conversation"
              aria-keyshortcuts="Shift+N"
              onclick={openComposer}
            >
              <SquarePen class="size-4" />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content class="flex items-center gap-2">
          New Conversation
          <span class="text-xs text-muted-foreground">{formatForDisplay("Shift+N")}</span>
        </Tooltip.Content>
      </Tooltip.Root>
      <Button
        variant="secondary"
        class="h-9 min-w-0 flex-1 justify-start gap-2 border border-card-foreground/10 bg-card px-2.5 font-normal text-muted-foreground !outline-none !ring-0 !ring-transparent transition-colors hover:border-card-foreground/15 hover:bg-muted/50 hover:text-foreground"
        aria-label="Search"
        aria-keyshortcuts="Meta+K Control+K"
        onclick={openPalette}
      >
        <Search class="size-4 shrink-0" />
        <span aria-hidden="true" class="flex-1 truncate text-left text-sm">Search</span>
        <kbd
          aria-hidden="true"
          class="shrink-0 rounded-sm border border-border/60 bg-background/40 px-1 py-0.5 font-sans text-[10px] leading-none text-muted-foreground"
          >{formatForDisplay("Mod+K")}</kbd
        >
      </Button>
    </div>
  {/if}
</Sidebar.Header>
