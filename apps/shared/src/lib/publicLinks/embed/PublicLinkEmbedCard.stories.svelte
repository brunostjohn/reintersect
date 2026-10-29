<script module lang="ts">
  import type { PublicLinkPageState, PublicLinkWire } from "$lib/publicLinks/types";
  import { PUBLIC_LINK_EMBED_WIDTH } from "@reintersect/effect/schema/permalinkUrls";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
  import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
  import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";
  import PublicLinkEmbedCard from "./PublicLinkEmbedCard.svelte";

  const { chat, decision, longPost, passport, passportWithPeople, post } =
    PUBLIC_LINK_STORY_FIXTURES;

  const {
    message,
    messageWithoutText,
    conversation,
    conversationDiscussing,
    outcome,
    outcomeWaiting,
  } = PUBLIC_CHAT_STORY_FIXTURES;

  const { story, untitled } = PUBLIC_STORY_STORY_FIXTURES;

  const PAGE_PATH = "/post/Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  const BACKEND_URL = "https://api.reintersect.com";

  const LOGO =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' fill='%230f766e'/><path d='M11 29 20 11l9 18' stroke='white' stroke-width='3.5' fill='none'/></svg>";

  const LONG_TITLE: PublicLinkWire = {
    ...longPost,
    workspace: {
      ...longPost.workspace,
      name: "Northwind Traders International Holdings",
      logoUrl: LOGO,
    },
    circle: { name: "Customer research and the importer launch working group", emoji: "🧪" },
  };

  const ready = (link: PublicLinkWire): PublicLinkPageState => ({ _tag: "Ready", link });

  const { Story } = defineMeta({
    title: "Share/Public link embed card",
    component: PublicLinkEmbedCard,
    parameters: { layout: "centered" },
  });

  const LIGHT = { darkMode: { current: "light" } };
  const DARK = { darkMode: { current: "dark" } };
</script>

{#snippet frame(
  state: PublicLinkPageState,
  width = PUBLIC_LINK_EMBED_WIDTH,
  loadedImages: ReadonlyArray<string> = [LOGO],
)}
  <div style:width={`${width}px`}>
    <PublicLinkEmbedCard {state} pagePath={PAGE_PATH} backendUrl={BACKEND_URL} {loadedImages} />
  </div>
{/snippet}

<Story name="Post" asChild>{@render frame(ready(post))}</Story>

<Story name="Decision" asChild>{@render frame(ready(decision))}</Story>

<Story name="Chat" asChild>{@render frame(ready(chat))}</Story>

<Story name="Message" asChild>{@render frame(ready(message))}</Story>

<Story name="Message without text" asChild>{@render frame(ready(messageWithoutText))}</Story>

<Story name="Whole conversation" asChild>{@render frame(ready(conversation))}</Story>

<Story name="Whole conversation, still discussing" asChild>
  {@render frame(ready(conversationDiscussing))}
</Story>

<Story name="Outcome" asChild>{@render frame(ready(outcome))}</Story>

<Story name="Outcome, nothing agreed" asChild>{@render frame(ready(outcomeWaiting))}</Story>

<Story name="Narrow, 320px outcome" asChild>{@render frame(ready(outcome), 320)}</Story>

<Story name="Light mode, whole conversation" asChild parameters={LIGHT}>
  {@render frame(ready(conversation))}
</Story>

<Story name="Passport" asChild>{@render frame(ready(passport))}</Story>

<Story name="Passport, people shown" asChild>{@render frame(ready(passportWithPeople))}</Story>

<Story name="Light mode, passport" asChild parameters={LIGHT}>
  {@render frame(ready(passport))}
</Story>

<Story name="Narrow, 320px passport" asChild>{@render frame(ready(passport), 320)}</Story>

<Story name="Story" asChild>{@render frame(ready(story))}</Story>

<Story name="Story, untitled" asChild>{@render frame(ready(untitled))}</Story>

<Story name="Light mode, story" asChild parameters={LIGHT}>{@render frame(ready(story))}</Story>

<Story name="Narrow, 320px story" asChild>{@render frame(ready(story), 320)}</Story>

<Story name="Long title and names" asChild>{@render frame(ready(LONG_TITLE))}</Story>

<Story
  name="Workspace logo that didn't load"
  asChild
  play={async ({ canvasElement }) => {
    const logo = within(canvasElement).getByRole("img", { name: LONG_TITLE.workspace.name });

    await expect(logo).toHaveAttribute("data-face", "fallback");
    await expect(logo.querySelector("img")).toBeNull();
    await expect(logo).toHaveTextContent("NO");
  }}
>
  {@render frame(ready(LONG_TITLE), PUBLIC_LINK_EMBED_WIDTH, [])}
</Story>

<Story name="Missing" asChild>{@render frame({ _tag: "Missing" })}</Story>

<Story name="Unavailable" asChild>
  {@render frame({ _tag: "Unavailable", reason: "upstream" })}
</Story>

<Story name="Light mode" asChild parameters={LIGHT}>{@render frame(ready(decision))}</Story>

<Story name="Light mode, missing" asChild parameters={LIGHT}>
  {@render frame({ _tag: "Missing" })}
</Story>

<Story name="Dark mode" asChild parameters={DARK}>{@render frame(ready(post))}</Story>

<Story name="Narrow, 320px decision" asChild>{@render frame(ready(decision), 320)}</Story>

<Story name="Narrow, 320px long title" asChild>{@render frame(ready(LONG_TITLE), 320)}</Story>
