<script lang="ts">
  import { hide, onUnreadCountChange, show } from "@intercom/messenger-js-sdk";
  import BadgePlus from "@lucide/svelte/icons/badge-plus";
  import HeartHandshake from "@lucide/svelte/icons/heart-handshake";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import LogOut from "@lucide/svelte/icons/log-out";
  import SquareKanban from "@lucide/svelte/icons/square-kanban";
  import Ticket from "@lucide/svelte/icons/ticket";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, cn, Dropdown, Sidebar, Skeleton } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { openChangelogPopup } from "featurebase-js";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { IdentityName } from "$lib/components/identity";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import UserFooterWarnings from "$lib/components/ui/sidebar/warnings/UserFooterWarnings.svelte";
  import UserAvatar from "$lib/components/ui/UserAvatar.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useIsDesktop } from "$lib/hooks";
  import { createLogoutMutation } from "$lib/logout";
  import { usePushNotifications } from "$lib/pushNotifications";

  const isDesktop = useIsDesktop();
  const sidebar = Sidebar.useSidebar();
  const pushNotifications = usePushNotifications();
  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const logoutMutation = createLogoutMutation({
    unregisterCurrentDevice: () => pushNotifications.unregisterCurrentDevice(),
  });
  const restoreSetup = useZeroMutation(() => ({
    mutator: mutators.member.restoreSetupChecklist,
    errorMessage: m.sidebar_account_show_setup_failed(),
  }));

  const setupHidden = $derived(meMemberQuery.current?.setupChecklistDismissedAt != null);

  let accountMenuOpen = $state(false);

  const handleChangelog = () => {
    openChangelogPopup();
    accountMenuOpen = false;
  };

  const openReferrals = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);

    void goto(resolve("/settings/workspace/referrals"), {
      state: { settingsReturnMeToUrl: page.url.pathname },
    });
  };

  let intercomOpen = $state(false);
  let unreadCount = $state(0);
  const intercomToggle = () => {
    if (intercomOpen) {
      hide();
      intercomOpen = false;
    } else {
      show();
      intercomOpen = true;
    }
  };

  onMount(() => {
    onUnreadCountChange((count: number) => {
      if (count < 1) return;

      unreadCount = count;
      toast.info(m.sidebar_account_support_unread_toast({ count }), {
        action: {
          label: m.sidebar_account_support_unread_view(),
          onClick: () => {
            show();
            intercomOpen = true;
          },
        },
      });
    });
  });
</script>

{#snippet accountMenu()}
  <Dropdown.Root bind:open={accountMenuOpen}>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class={cn("flex h-full w-full flex-row items-center justify-start gap-2 p-2 desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25")}
        >
          <UserAvatar sizes="32px" class="size-8" placeholderClass="text-xs" />
          <div class="flex flex-col items-start justify-start">
            <p class="text-sm font-medium">
              <IdentityName name={userDisplayName(meMemberQuery.current?.user, "") || undefined} />
            </p>
            {#if meMemberQuery.current?.subtitle}
              <p class="text-xs text-muted-foreground">{meMemberQuery.current.subtitle}</p>
            {/if}
          </div>
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content
      class={cn(
        "w-[--bits-dropdown-menu-anchor-width] min-w-56 rounded-lg",
        isDesktop.current ? "" : "bg-opacity-50 backdrop-blur-lg"
      )}
      align="end"
      sideOffset={4}
    >
      <Dropdown.Label class="p-0 max-md:p-0 font-normal">
        <div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
          <AvatarWrapper
            sizes="32px"
            memberId={meMemberQuery.current?.id}
            user={meMemberQuery.current?.user ?? null}
            class="size-8"
          />
          <div class="grid flex-1 text-left text-sm leading-tight">
            {#if meMemberQuery.current?.user}
              <span class="truncate font-semibold"
                >{userDisplayName(meMemberQuery.current.user)}</span
              >
            {/if}
            <span class="truncate text-xs">{meMemberQuery.current?.user?.email}</span>
          </div>
        </div>
      </Dropdown.Label>
      <Dropdown.Separator />
      <Dropdown.Item class="gap-2" onSelect={openReferrals}>
        <Ticket />
        {m.sidebar_account_invite_another_team()}
      </Dropdown.Item>
      <Dropdown.Item class="gap-2" onSelect={intercomToggle}>
        <HeartHandshake />
        {m.sidebar_account_support()}

        {#if unreadCount > 0}
          <div
            class="ml-auto flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-xs text-destructive-foreground"
          >
            <span>{unreadCount}</span>
          </div>
        {/if}
      </Dropdown.Item>
      <Dropdown.Item class="gap-2">
        <a
          class="contents"
          data-featurebase-link
          href="https://roadmap.reintersect.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <SquareKanban />
          {m.sidebar_account_roadmap()}
        </a>
      </Dropdown.Item>
      <Dropdown.Item class="gap-2" onSelect={handleChangelog}>
        <BadgePlus />
        {m.sidebar_account_changelog()}
      </Dropdown.Item>
      {#if setupHidden}
        <Dropdown.Item
          class="gap-2"
          onSelect={() => {
            analytics.capture("setup_checklist_restored", { source: "user_menu" });
            void restoreSetup.mutate({});
          }}
        >
          <ListChecks />
          {m.sidebar_account_show_setup()}
        </Dropdown.Item>
      {/if}
      <Dropdown.Item
        class="gap-2"
        closeOnSelect={false}
        disabled={logoutMutation.isPending}
        onSelect={() => logoutMutation.mutate()}
      >
        {#if logoutMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_signing_out()}
        {:else}
          <LogOut />
          {m.auth_sign_out()}
        {/if}
      </Dropdown.Item>
    </Dropdown.Content>
  </Dropdown.Root>
{/snippet}

<Sidebar.Footer class="flex flex-col items-center justify-between">
  <UserFooterWarnings />
  {#if meMemberQuery.current}
    {@render accountMenu()}
  {:else}
    <div class="flex h-full w-full items-center gap-2 p-2" aria-hidden="true">
      <Skeleton class="size-8 shrink-0 rounded-full" />
      <div class="flex flex-col gap-1">
        <Skeleton class="h-4 w-28" />
        <Skeleton class="h-3 w-20" />
      </div>
    </div>
  {/if}
</Sidebar.Footer>
