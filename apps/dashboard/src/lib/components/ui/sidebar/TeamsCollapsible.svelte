<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  // import { Home } from "@reintersect/ui/icons";
  import { page } from "$app/state";
  import { postsInCircle, thisCircle } from "@reintersect/backend/zeroSchema";
  import { useHoverPrefetch } from "$lib/hooks";
  import { resolve } from "$app/paths";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
    notificationCount: number;
  }

  const { name, emoji, slug, notificationCount }: Props = $props();

  const isNotify = $derived(notificationCount > 0);

  const hoverPrefetch = useHoverPrefetch((auth) => ({
    queries: [
      thisCircle(auth, { memberId: auth.memberId, orgId: auth.orgId, circleSlug: slug }),
      postsInCircle(auth, { memberId: auth.memberId, circleSlug: slug }),
    ],
    ttl: "10m",
  }));

  // const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  // const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));
</script>

<Sidebar.MenuItem {@attach hoverPrefetch.attachment}>
  <!-- <Collapsible.Root open={isCollapsibleOpen}>
    <Collapsible.Trigger>
      {#snippet child()} -->
  <Sidebar.MenuButton isActive={page.url.pathname.startsWith(`/circles/${slug}`)}>
    {#snippet child({ props })}
      <a href={resolve(`/circles/${slug}`)} {...props} data-sveltekit-preload-code="viewport">
        <p>{emoji}</p>
        <span class:font-medium={isNotify}>{name}</span>
      </a>
    {/snippet}
  </Sidebar.MenuButton>
  {#if isNotify}
    <Sidebar.MenuBadge>{notificationCount}</Sidebar.MenuBadge>
  {/if}
  <!-- {/snippet}
    </Collapsible.Trigger>
    <Collapsible.Content>
      <Sidebar.MenuSub class="border-muted-foreground/30">
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={isHomeActive}>
            <Home />
            <a href={resolve(`/circles/${slug}`)}>Home</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem> -->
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
  <!-- </Sidebar.MenuSub>
    </Collapsible.Content>
  </Collapsible.Root> -->
</Sidebar.MenuItem>
