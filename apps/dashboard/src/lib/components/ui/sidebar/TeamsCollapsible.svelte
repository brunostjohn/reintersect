<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  // import { Home } from "@reintersect/ui/icons";
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import { usePrefetch } from "$lib/hooks";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
    notificationCount: number;
  }

  const { name, emoji, slug, notificationCount }: Props = $props();

  const isNotify = $derived(notificationCount > 0);

  const auth = useAuthContext();

  const _thisCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.thisCircle({
      memberId: auth.memberId,
      orgId: auth.orgId,
      circleSlug: slug,
    }),
    ttl: "10m",
  }));

  const _postsInCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.postsInCircle({ memberId: auth.memberId, circleSlug: slug }),
    ttl: "10m",
  }));

  // const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  // const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));
</script>

<Sidebar.MenuItem>
  <!-- <Collapsible.Root open={isCollapsibleOpen}>
    <Collapsible.Trigger>
      {#snippet child()} -->
  <Sidebar.MenuButton
    isActive={page.url.pathname.startsWith(`/circles/${slug}`)}
    {...testIdProps("circleButton")}
  >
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
