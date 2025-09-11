<script lang="ts">
  import { Sidebar, Collapsible } from "@reintersect/ui";
  import { Home } from "@reintersect/ui/icons";
  import { page } from "$app/state";
  import { postsInCircle, thisCircle } from "@reintersect/backend/zeroSchema";
  import { useSession, useHoverPrefetch } from "$lib/hooks";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
    notificationCount: number;
  }

  const { name, emoji, slug, notificationCount }: Props = $props();

  const isNotify = $derived(notificationCount > 0);

  const session = useSession();

  const thisCircleHoverPrefetch = useHoverPrefetch(() => ({
    queries: thisCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.member?.organizationId,
        userId: $session.data?.member?.userId,
      },
      slug
    ),
    ttl: "forever",
  }));
  const postsInCircleHoverPrefetch = useHoverPrefetch(() => ({
    queries: postsInCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.member?.organizationId,
        userId: $session.data?.member?.userId,
      },
      slug
    ),
    ttl: "1h",
  }));

  const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));
</script>

<Sidebar.MenuItem
  {@attach thisCircleHoverPrefetch.attachment}
  {@attach postsInCircleHoverPrefetch.attachment}
>
  <Collapsible.Root open={isCollapsibleOpen}>
    <Collapsible.Trigger>
      {#snippet child()}
        <Sidebar.MenuButton isActive={!isHomeActive && isCollapsibleOpen}>
          {#snippet child({ props })}
            <a href="/circles/{slug}" {...props} data-sveltekit-preload-code="viewport">
              <p>{emoji}</p>
              <span class:font-medium={isNotify}>{name}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
        {#if isNotify}
          <Sidebar.MenuBadge>{notificationCount}</Sidebar.MenuBadge>
        {/if}
      {/snippet}
    </Collapsible.Trigger>
    <Collapsible.Content>
      <Sidebar.MenuSub class="border-muted-foreground/30">
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={isHomeActive}>
            <Home />
            <a href="/circles/{slug}">Home</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <!-- <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton
            isActive={page.url.pathname.startsWith(`/circles/${slug}/messageboard`)}
          >
            <Mail />
            <a href="/circles/{slug}/messageboard">Message Board</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton
            isActive={page.url.pathname.startsWith(`/circles/${slug}/bookmarks`)}
          >
            <Link />
            <a href="/circles/{slug}/bookmarks">Bookmarks</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={page.url.pathname.startsWith(`/circles/${slug}/qna`)}>
            <MessageCircleQuestion />
            <a href="/circles/{slug}/qna">Questions & Answers</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={page.url.pathname.startsWith(`/circles/${slug}/docs`)}>
            <BookText />
            <a href="/circles/{slug}/docs">Docs</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem> -->
      </Sidebar.MenuSub>
    </Collapsible.Content>
  </Collapsible.Root>
</Sidebar.MenuItem>
