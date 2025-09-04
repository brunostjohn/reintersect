<script lang="ts">
  import { Sidebar, Collapsible } from "@reintersect/ui";
  import { Home } from "@reintersect/ui/icons";
  import { page } from "$app/state";
  import { queries } from "$lib/backendClient";
  import { useQueryClient } from "@tanstack/svelte-query";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
    notificationCount: number;
  }

  const { name, emoji, slug, notificationCount }: Props = $props();

  const isNotify = $derived(notificationCount > 0);

  const queryClient = useQueryClient();

  const ONE_MINUTE = 5 * 60 * 1000;
  let lastPrefetch = null as Date | null;
  let isPrefetching = false;
  const hoverPrefetch = async () => {
    if (
      isPrefetching ||
      (lastPrefetch instanceof Date && lastPrefetch.getTime() + ONE_MINUTE > Date.now())
    )
      return;

    isPrefetching = true;

    const teamsOptions = queries.team({ slug }).get.queryOptions();
    const teamsInfiniteOptions = queries
      .team({ slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: {
          limit: 10,
        },
      });

    await Promise.all([
      queryClient.prefetchQuery(teamsOptions),
      queryClient.prefetchInfiniteQuery({
        ...teamsInfiniteOptions,
        getNextPageParam: (lastPage) => lastPage?.nextCursor,
      }),
    ]);

    lastPrefetch = new Date();
    isPrefetching = false;
  };

  const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));
</script>

<Sidebar.MenuItem onmouseenter={hoverPrefetch}>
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
