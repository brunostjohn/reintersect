<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { Sidebar } from "@reintersect/ui";
  import { IsIdle, watch } from "runed";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePrefetch } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";

  interface Props {
    firstName: string;
    lastName: string;
    id: string;
  }

  const { firstName, lastName, id }: Props = $props();

  const _personPrefetch = usePrefetch(() => ({
    queries: queries.people.person({ memberId: id }),
    ttl: "10m",
  }));

  const _messagesWithPersonPrefetch = usePrefetch(() => ({
    queries: queries.people.messagesPaginated({
      personId: id,
      dir: "backward",
      limit: 100,
    }),
    ttl: "5m",
  }));

  const conversationQuery = useZeroQuery(() => queries.people.conversation({ fromMemberId: id }));
  const sidebar = Sidebar.useSidebar();

  let unreadCount = $state(conversationQuery.current?.unreadCount ?? 0);
  const isIdle = new IsIdle({ timeout: 1000 });
  const isViewingConversation = $derived(
    page.url.pathname.startsWith(`/people/${id}`) && !isIdle.current,
  );

  watch(
    () => [conversationQuery.current?.unreadCount, isIdle.current],
    () => {
      const newUnreadCount = conversationQuery.current?.unreadCount ?? 0;

      if (newUnreadCount < unreadCount || !isViewingConversation) {
        unreadCount = newUnreadCount;
      }
    },
  );

  const handleSelectPerson = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
    goto(resolve(`/people/${id}`));
  };
</script>

<Sidebar.MenuItem>
  <Sidebar.MenuButton
    isActive={page.url.pathname === `/people/${id}`}
    onclick={handleSelectPerson}
    {...testIdProps("personButton")}
  >
    <AvatarWrapper memberId={id} class="size-4" />
    <p>{firstName} {lastName}</p>
    {#if unreadCount > 0}
      <Sidebar.MenuBadge>{unreadCount}</Sidebar.MenuBadge>
    {/if}
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
