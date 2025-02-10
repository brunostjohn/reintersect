<script lang="ts">
  import { Sidebar, Collapsible } from "@reintersect/ui";
  import { BookText, Home, Mail, MessageCircleQuestion } from "@reintersect/ui/icons";

  interface Props {
    name: string;
    emoji: string;
    id: string;
  }

  const { name, emoji, id }: Props = $props();
</script>

<Sidebar.MenuItem>
  <Collapsible.Root>
    <Collapsible.Trigger>
      {#snippet child({ props })}
        <Sidebar.MenuButton {...props}>
          {#snippet child({ props })}
            <a href="/teams/{id}" {...props}>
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
          <Sidebar.MenuSubButton>
            <Home />
            <a href="/teams/{id}">Home</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton>
            <Mail />
            <a href="/teams/{id}/messageboard">Message Board</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton>
            <MessageCircleQuestion />
            <a href="/teams/{id}/qna">Questions & Answers</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton>
            <BookText />
            <a href="/teams/{id}/docs">Docs</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
      </Sidebar.MenuSub>
    </Collapsible.Content>
  </Collapsible.Root>
</Sidebar.MenuItem>
