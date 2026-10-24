<script module lang="ts">
  import "@fontsource/geist/400.css";
  import "@fontsource/geist/500.css";
  import "@fontsource/geist/600.css";
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect } from "storybook/test";
  import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
  import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
  import { GEIST_TEXT_MEASURE } from "./ogTextMeasureFixture";
  import PublicLinkOgCard from "./PublicLinkOgCard.svelte";
  import { publicLinkOgCard } from "./publicLinkCard";

  const {
    message,
    messageWithoutText,
    conversation,
    conversationDiscussing,
    emptyConversation,
    outcome,
    outcomeDecided,
    outcomeWaiting,
  } = PUBLIC_CHAT_STORY_FIXTURES;

  const LONG_MESSAGE: PublicLinkWire = {
    ...message,
    payload: {
      ...message.payload,
      message: {
        ...message.payload.message,
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Shipping Thursday works, as long as the annual discount line is final by Wednesday noon and support has the new plan names before the page goes live.",
                },
              ],
            },
          ],
        },
      },
    },
  };

  const LONG_TITLE: PublicLinkWire = {
    ...outcome,
    link: {
      ...outcome.link,
      title: "Pricing page copy, the annual discount line and what support needs before Thursday",
    },
  };

  const expectFaceBesideAuthor = async (canvasElement: HTMLElement) => {
    const face = canvasElement.querySelector("[data-og-message-face]")?.getBoundingClientRect();
    const author = canvasElement.querySelector("[data-og-message-author]")?.getBoundingClientRect();

    await expect(face?.top).toBeCloseTo(author?.top ?? Number.NaN, 0);
    await expect(face?.right ?? Number.NaN).toBeLessThan(author?.left ?? Number.NaN);
  };

  const cardOf = (link: PublicLinkWire) =>
    publicLinkOgCard(link, { images: new Map(), emojiAccent: null, measure: GEIST_TEXT_MEASURE });

  const { Story } = defineMeta({
    title: "Share/Public link OG card, chat",
    component: PublicLinkOgCard,
    parameters: { layout: "centered" },
  });
</script>

{#snippet frame(link: PublicLinkWire)}
  <div
    class="overflow-hidden"
    style:width="{OG_IMAGE_WIDTH}px"
    style:height="{OG_IMAGE_HEIGHT}px"
    data-og-card=""
  >
    <PublicLinkOgCard card={cardOf(link)} />
  </div>
{/snippet}

<Story
  name="Message"
  asChild
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-og-card]")).toHaveTextContent(
      message.payload.message.author.name,
    );
    await expectFaceBesideAuthor(canvasElement);
  }}
>
  {@render frame(message)}
</Story>

<Story
  name="Message, long text"
  asChild
  play={async ({ canvasElement }) => {
    await expectFaceBesideAuthor(canvasElement);
  }}
>
  {@render frame(LONG_MESSAGE)}
</Story>

<Story name="Message without text" asChild>{@render frame(messageWithoutText)}</Story>

<Story name="Whole conversation" asChild>{@render frame(conversation)}</Story>

<Story name="Whole conversation, waiting and no line" asChild>
  {@render frame(emptyConversation)}
</Story>

<Story
  name="Whole conversation, still discussing"
  asChild
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-og-card]")).not.toHaveTextContent(
      m.circle_chat_status_phase({ phase: "discussing" }),
    );
  }}
>
  {@render frame(conversationDiscussing)}
</Story>

<Story
  name="Outcome, agreed"
  asChild
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-og-card]")).toHaveTextContent(
      m.public_links_viewer_og_agreed(),
    );
  }}
>
  {@render frame(outcome)}
</Story>

<Story name="Outcome, decided" asChild>{@render frame(outcomeDecided)}</Story>

<Story name="Outcome, nothing agreed" asChild>{@render frame(outcomeWaiting)}</Story>

<Story name="Outcome, long title" asChild>{@render frame(LONG_TITLE)}</Story>
