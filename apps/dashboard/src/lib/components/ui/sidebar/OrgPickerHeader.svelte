<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dropdown, IsTabletOrBelow, Sidebar, Skeleton, Tooltip } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import StaggeredShow from "@reintersect/ui/components/StaggeredShow";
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
  import Shortcut from "$lib/components/Shortcut.svelte";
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
      toast.error(m.sidebar_org_switch_failed(), {
        description: dev ? error.message : m.common_feedback_try_again_sentence(),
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

<Tooltip.Provider delayDuration={700} skipDelayDuration={1}>
  <Sidebar.Header class="desktop:pt-8 desktop:lg:pt-0">
    <div class="flex min-w-0 items-center gap-1.5">
      <div class="min-w-0 flex-1">
        <Dropdown.Root bind:open={orgDropdownOpen}>
          <Dropdown.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                class="flex w-full min-w-0 flex-row items-center justify-start gap-1.5 p-2 desktop:hover:bg-muted-foreground/25"
                variant="ghost"
                aria-label={m.sidebar_org_switch_workspace()}
                disabled={!myOrgsQuery.current || pickOrgMutation.isPending}
              >
                {#if thisOrg.current}
                  <div class="relative shrink-0">
                    <OrgAvatarWrapper
                      src={wrapApollo(thisOrg.current?.logo)}
                      srcset={buildAvatarSrcset({ image: thisOrg.current?.logo, imageTransformedAt: thisOrg.current?.imageTransformedAt })}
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
                        <span class="sr-only">{m.sidebar_org_unread_other_workspace()}</span>
                      </span>
                    {/if}
                  </div>
                  <p class="truncate font-medium">
                    {thisOrg.current?.name}
                  </p>
                  {#if pickOrgMutation.isPending}
                    <LoaderCircle class="size-4 shrink-0 animate-spin" />
                  {/if}
                {:else}
                  <StaggeredShow delay={100}>
                    <Skeleton class="size-6" />
                    <Skeleton class="h-4 w-24" />
                  </StaggeredShow>
                {/if}
                <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" />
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
                  srcset={buildAvatarSrcset({ image: org.logo, imageTransformedAt: org.imageTransformedAt })}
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
                    <span class="sr-only">{m.sidebar_org_unread_notifications()}</span>
                  </span>
                {/if}
              </Dropdown.Item>
            {/each}
            <NewOrgDialog {onDone} />
          </Dropdown.Content>
        </Dropdown.Root>
      </div>

      {#if !isTabletOrBelow.current}
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                variant="ghost"
                class="size-8 shrink-0 rounded-full p-0 text-foreground/90 hover:text-foreground desktop:hover:bg-muted-foreground/25 [&_svg]:size-[18px]"
                aria-label={m.common_actions_search()}
                aria-keyshortcuts="Meta+K Control+K"
                onclick={openPalette}
              >
                <Search strokeWidth={1.75} />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="flex items-center gap-2">
            {m.sidebar_header_search_or_ask()}
            <kbd
              class="rounded border border-border px-1 py-0.5 font-sans text-xs leading-none tracking-normal text-muted-foreground"
            >
              {formatForDisplay("Mod+K")}
            </kbd>
          </Tooltip.Content>
        </Tooltip.Root>

        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                class="size-[30px] shrink-0 rounded-full bg-brand-600 p-0 text-white hover:bg-brand-700 [&_svg]:size-[15px]"
                aria-label={m.sidebar_header_new_conversation()}
                aria-keyshortcuts="Shift+N"
                onclick={openComposer}
              >
                <Pencil strokeWidth={1.75} />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="flex items-center gap-2">
            {m.sidebar_header_new_conversation()}
            <Shortcut
              shift
              keys="N"
              iconClass="size-3.5"
              class="gap-1 border border-border bg-transparent px-1.5 py-1 text-foreground/80"
            />
          </Tooltip.Content>
        </Tooltip.Root>
      {/if}
    </div>
  </Sidebar.Header>
</Tooltip.Provider>
