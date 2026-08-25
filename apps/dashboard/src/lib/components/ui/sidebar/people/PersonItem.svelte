<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Sidebar } from "@reintersect/ui";
  import { watch } from "runed";
  import { goto, preloadCode } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { useIsIdle } from "$lib/stores/idle.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    id: string;
    user: NonNullable<QueryResultType<typeof queries.people.myPeople>[number]["user"]>;
    unreadCount: number;
  }

  const { id, user, unreadCount }: Props = $props();

  const sidebar = Sidebar.useSidebar();

  // svelte-ignore state_referenced_locally
  let displayedUnreadCount = $state(unreadCount);
  const isIdle = useIsIdle(1000);
  const isViewingConversation = $derived(
    page.url.pathname.startsWith(`/people/${id}`) && !isIdle.current,
  );

  watch(
    () => [unreadCount, isIdle.current],
    () => {
      if (unreadCount < displayedUnreadCount || !isViewingConversation) {
        displayedUnreadCount = unreadCount;
      }
    },
  );

  const handleSelectPerson = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
    goto(resolve(`/people/${id}`));
  };

  let prefetchIntent = $state(false);
  const latchPrefetch = () => {
    prefetchIntent = true;
    void preloadCode(resolve(`/people/${id}`));
  };
</script>

{#if prefetchIntent}
  <PersonPrefetches {id} />
{/if}

<Sidebar.MenuItem onpointerenter={latchPrefetch} onfocusin={latchPrefetch}>
  <Sidebar.MenuButton
    isActive={page.url.pathname === `/people/${id}`}
    onclick={handleSelectPerson}
    {...testIdProps("personButton")}
    class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
  >
    <AvatarWrapper memberId={id} {user} class="size-4" />
    <p>{userDisplayName(user)}</p>
    {#if displayedUnreadCount > 0}
      <Sidebar.MenuBadge>{displayedUnreadCount}</Sidebar.MenuBadge>
    {/if}
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
