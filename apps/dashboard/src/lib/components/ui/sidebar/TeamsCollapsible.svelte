<script lang="ts">
  import { page } from "$app/state";
  import { Sidebar, Collapsible } from "@reintersect/ui";
  import { BookText, Home, Link, Mail, MessageCircleQuestion } from "@reintersect/ui/icons";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
  }

  const { name, emoji, slug }: Props = $props();
</script>

<Sidebar.MenuItem>
  <Collapsible.Root open={!!slug && page.url.pathname.startsWith(`/teams/${slug}`)}>
    <Collapsible.Trigger>
      {#snippet child()}
        <Sidebar.MenuButton>
          {#snippet child({ props })}
            <a href="/teams/{slug}" {...props}>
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
          <Sidebar.MenuSubButton isActive={page.url.pathname === `/teams/${slug}`}>
            <Home />
            <a href="/teams/{slug}">Home</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <!-- <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton
            isActive={page.url.pathname.startsWith(`/teams/${slug}/messageboard`)}
          >
            <Mail />
            <a href="/teams/{slug}/messageboard">Message Board</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton
            isActive={page.url.pathname.startsWith(`/teams/${slug}/bookmarks`)}
          >
            <Link />
            <a href="/teams/{slug}/bookmarks">Bookmarks</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={page.url.pathname.startsWith(`/teams/${slug}/qna`)}>
            <MessageCircleQuestion />
            <a href="/teams/{slug}/qna">Questions & Answers</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={page.url.pathname.startsWith(`/teams/${slug}/docs`)}>
            <BookText />
            <a href="/teams/{slug}/docs">Docs</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem> -->
      </Sidebar.MenuSub>
    </Collapsible.Content>
  </Collapsible.Root>
</Sidebar.MenuItem>
