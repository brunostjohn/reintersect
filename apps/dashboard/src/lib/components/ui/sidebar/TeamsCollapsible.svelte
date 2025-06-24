<script lang="ts">
  import { Sidebar, Collapsible } from "@reintersect/ui";
  import { Home } from "@reintersect/ui/icons";
  import { page } from "$app/state";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
  }

  const { name, emoji, slug }: Props = $props();
</script>

<Sidebar.MenuItem>
  <Collapsible.Root open={!!slug && page.url.pathname.startsWith(`/circles/${slug}`)}>
    <Collapsible.Trigger>
      {#snippet child()}
        <Sidebar.MenuButton>
          {#snippet child({ props })}
            <a href="/circles/{slug}" {...props}>
              <p>{emoji}</p>
              <span>{name}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      {/snippet}
    </Collapsible.Trigger>
    <Collapsible.Content>
      <Sidebar.MenuSub class="border-muted-foreground/30">
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={page.url.pathname === `/circles/${slug}`}>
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
