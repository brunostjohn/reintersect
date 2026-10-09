<script module lang="ts">
  import type { PublicLinkWire } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PublicLinkMasthead from "./PublicLinkMasthead.svelte";
  import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";

  const { chat, decision, post } = PUBLIC_LINK_STORY_FIXTURES;

  const LOGO =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' fill='%230f766e'/><path d='M11 29 20 11l9 18' stroke='white' stroke-width='3.5' fill='none'/></svg>";

  const WITH_LOGO: PublicLinkWire = {
    ...decision,
    workspace: { ...decision.workspace, logoUrl: LOGO },
  };

  const LONG_NAMES: PublicLinkWire = {
    ...post,
    workspace: { ...post.workspace, name: "Northwind Traders International Holdings" },
    circle: { name: "Customer research and the importer launch working group", emoji: "🧪" },
    sharer: { ...post.sharer, name: "Maria-Fernanda Albuquerque de Souza" },
  };

  const NO_EMOJI: PublicLinkWire = { ...post, circle: { name: "Platform", emoji: null } };

  const SHARED_BY_AUTHOR: PublicLinkWire = { ...post, sharer: post.payload.conversation.author };

  const REINTERSECT_AGENT: PublicLinkWire = {
    ...chat,
    payload: { ...chat.payload, agent: { ...chat.payload.agent, harness: null } },
  };

  const LONG_CHAT_NAMES: PublicLinkWire = {
    ...chat,
    link: {
      ...chat.link,
      title: "Replicator incidents, the postmortem and the eu-west rollout plan for 0.25.1",
    },
    workspace: { ...chat.workspace, name: "Northwind Traders International Holdings" },
    payload: {
      ...chat.payload,
      owner: { ...chat.payload.owner, name: "Maria-Fernanda Albuquerque de Souza" },
    },
  };

  const { Story } = defineMeta({
    title: "Share/Public link masthead",
    component: PublicLinkMasthead,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet column(link: PublicLinkWire)}
  <div class="min-h-svh bg-background text-foreground">
    <div class="mx-auto w-full max-w-3xl px-4 pt-6 sm:px-6 sm:pt-8">
      <PublicLinkMasthead {link} />
    </div>
  </div>
{/snippet}

<Story name="Post in a circle" asChild>{@render column(post)}</Story>

<Story name="Post shared by its author" asChild>{@render column(SHARED_BY_AUTHOR)}</Story>

<Story name="Workspace logo" asChild>{@render column(WITH_LOGO)}</Story>

<Story name="Circle without an emoji" asChild>{@render column(NO_EMOJI)}</Story>

<Story name="Chat" asChild>{@render column(chat)}</Story>

<Story name="Chat with the Reintersect agent" asChild>{@render column(REINTERSECT_AGENT)}</Story>

<Story name="Long names" asChild>{@render column(LONG_NAMES)}</Story>

<Story name="Phone, long names" asChild globals={PHONE}>{@render column(LONG_NAMES)}</Story>

<Story name="Phone, chat" asChild globals={PHONE}>{@render column(chat)}</Story>

<Story name="Phone, chat with long names" asChild globals={PHONE}>
  {@render column(LONG_CHAT_NAMES)}
</Story>

<Story name="Light mode" asChild parameters={LIGHT}>{@render column(WITH_LOGO)}</Story>

<Story name="Light mode, chat" asChild parameters={LIGHT}>{@render column(chat)}</Story>
