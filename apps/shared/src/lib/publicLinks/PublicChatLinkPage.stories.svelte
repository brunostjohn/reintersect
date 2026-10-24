<script module lang="ts">
  import type { ViewerCall } from "$lib/workspaceBanner/viewerCallWire";
  import type { PublicLinkWire } from "./types";
  import { STORY_BACKEND_URL } from "@reintersect/connect-svelte/fixtures";
  import { m } from "@reintersect/copy/messages";
  import { PUBLIC_LINK_SEGMENTS, publicLinkPath } from "@reintersect/effect/schema/permalinkUrls";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { expect, waitFor, within } from "storybook/test";
  import { viewerCallQueryKey } from "$lib/workspaceBanner/viewerCallQuery";
  import { NOT_A_MEMBER } from "$lib/workspaceBanner/viewerCallWire";
  import PublicLinkPage from "./PublicLinkPage.svelte";
  import { PUBLIC_CHAT_STORY_FIXTURES } from "./publicChatStoryFixture";

  const {
    message,
    messageReply,
    messageFromReintersect,
    messageWithoutText,
    conversation,
    conversationFromPost,
    conversationDiscussing,
    conversationLineHidden,
    longConversation,
    emptyConversation,
    outcome,
    outcomeDecided,
    outcomeWaiting,
  } = PUBLIC_CHAT_STORY_FIXTURES;

  const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  const SHARE_ORIGIN = "https://shared.reintersect.com";

  const PERMALINK_MESSAGE_ID = "message_long_640";

  const MEMBER: ViewerCall = {
    member: true,
    url: "https://app.reintersect.com/circles/product/conversation/post_pricing",
    circle: { name: "Product", emoji: "🚀" },
    workspace: null,
  };

  const pagePathOf = (link: PublicLinkWire) => publicLinkPath({ kind: link.kind, token: TOKEN });

  const storyPage = (kind: PublicLinkWire["kind"], hash = "") => ({
    sveltekit_experimental: {
      state: {
        page: {
          url: new URL(`${SHARE_ORIGIN}/${PUBLIC_LINK_SEGMENTS[kind]}/${TOKEN}${hash}`),
          params: { kind: PUBLIC_LINK_SEGMENTS[kind], token: TOKEN },
        },
      },
    },
  });

  const viewerClient = (answer: ViewerCall) => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });

    client.setQueryData(viewerCallQueryKey({ surface: "link", token: TOKEN }), answer);

    return client;
  };

  const { Story } = defineMeta({
    title: "Share/Public link page, chat",
    component: PublicLinkPage,
    parameters: {
      layout: "fullscreen",
      ...storyPage("chatConversation"),
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const MESSAGE_PAGE = storyPage("chatMessage");
</script>

{#snippet screen(link: PublicLinkWire, answer: ViewerCall = NOT_A_MEMBER)}
  {@const client = viewerClient(answer)}
  <div class="fixed inset-0 flex flex-col">
    <QueryClientProvider {client}>
      <PublicLinkPage
        {link}
        token={TOKEN}
        backendUrl={STORY_BACKEND_URL}
        pagePath={pagePathOf(link)}
      />
    </QueryClientProvider>
  </div>
{/snippet}

<Story
  name="Message"
  asChild
  parameters={MESSAGE_PAGE}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("public-message")).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-chat-topic")).toHaveTextContent(
      message.payload.conversation.title,
    );
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
  }}
>
  {@render screen(message)}
</Story>

<Story
  name="Message, inline reply"
  asChild
  parameters={MESSAGE_PAGE}
  play={async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId("connect-viewer-chat-reply-line");
    const name = within(line).getByText("Theo Park");
    await expect(line).toHaveTextContent(m.connect_viewer_chat_reply_off_page_prefix());
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    await expect(line.querySelector("a")).toBeNull();
  }}
>
  {@render screen(messageReply)}
</Story>

<Story name="Message from Reintersect, run card" asChild parameters={MESSAGE_PAGE}>
  {@render screen(messageFromReintersect)}
</Story>

<Story name="Message without text" asChild parameters={MESSAGE_PAGE}>
  {@render screen(messageWithoutText)}
</Story>

<Story name="Message, member" asChild parameters={MESSAGE_PAGE}>
  {@render screen(message, MEMBER)}
</Story>

<Story
  name="Whole conversation"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      conversation.payload.card.title,
    );
    await expect(canvas.getByTestId("public-conversation")).toHaveAttribute("data-shape", "whole");
    await expect(canvas.getByTestId("public-conversation-agreed")).toBeVisible();
    await expect(canvas.getAllByTestId("connect-viewer-chat-row").length).toBeGreaterThan(3);
    await expect(canvas.getAllByTestId("connect-viewer-chat-day").length).toBeGreaterThan(0);
    await expect(canvas.getAllByTestId("public-chat-event").length).toBeGreaterThan(2);
  }}
>
  {@render screen(conversation)}
</Story>

<Story
  name="Whole conversation that started as a post, with its Decision"
  asChild
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("#decision")).not.toBeNull();
  }}
>
  {@render screen(conversationFromPost)}
</Story>

<Story
  name="Whole conversation, still discussing"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("public-conversation-status")).toBeNull();
    await expect(canvas.getByTestId("public-conversation-faces")).toBeVisible();
    await expect(canvas.getByTestId("public-conversation-header")).toHaveTextContent(
      m.common_counts_messages({ count: conversationDiscussing.payload.card.messageCount }),
    );
  }}
>
  {@render screen(conversationDiscussing)}
</Story>

<Story
  name="Whole conversation, line not worth showing"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("public-conversation-stands")).toBeNull();
    await expect(canvas.getByTestId("public-conversation-status")).toBeVisible();
    await expect(canvas.getByTestId("public-conversation-header")).toHaveTextContent(
      conversationLineHidden.payload.card.title,
    );
  }}
>
  {@render screen(conversationLineHidden)}
</Story>

<Story
  name="Long conversation, virtual list with earlier messages left out"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("public-conversation-omitted")).toHaveTextContent(
      m.public_links_viewer_omitted({ count: longConversation.payload.omitted }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-viewer-layout="virtual"]')).not.toBeNull(),
    );
    await expect(canvas.getAllByTestId("connect-viewer-chat-row").length).toBeLessThan(
      longConversation.payload.items.length / 4,
    );
  }}
>
  {@render screen(longConversation)}
</Story>

<Story
  name="Long conversation, message anchor outside the first window"
  asChild
  parameters={storyPage("chatConversation", `#chat-${PERMALINK_MESSAGE_ID}`)}
  play={async ({ canvasElement }) => {
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector(`#chat-${PERMALINK_MESSAGE_ID}[data-permalink-target]`),
        ).not.toBeNull(),
      { timeout: 5000 },
    );
    const landed = canvasElement.querySelector(`#chat-${PERMALINK_MESSAGE_ID}`);
    const box = landed?.getBoundingClientRect();
    await expect(box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight).toBe(true);
  }}
>
  {@render screen(longConversation)}
</Story>

<Story
  name="Conversation with no messages yet"
  asChild
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-viewer-chat-row")).toBeNull();
  }}
>
  {@render screen(emptyConversation)}
</Story>

<Story
  name="Outcome"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("public-conversation")).toHaveAttribute(
      "data-shape",
      "outcome",
    );
    await expect(canvas.getByTestId("public-conversation-agreed")).toBeVisible();
    await expect(canvas.getByTestId("public-conversation-questions")).toBeVisible();
    await expect(canvas.getByTestId("public-conversation-people")).toBeVisible();
    await expect(canvas.queryByTestId("public-conversation-messages")).toBeNull();
  }}
>
  {@render screen(outcome)}
</Story>

<Story name="Outcome with a Decision" asChild>{@render screen(outcomeDecided)}</Story>

<Story
  name="Outcome, nothing agreed yet"
  asChild
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("public-conversation-no-outcome")).toBeVisible();
  }}
>
  {@render screen(outcomeWaiting)}
</Story>

<Story name="Outcome, member" asChild>{@render screen(outcome, MEMBER)}</Story>

<Story name="Phone 390, message" asChild globals={PHONE_390} parameters={MESSAGE_PAGE}>
  {@render screen(messageReply)}
</Story>

<Story
  name="Phone 390, whole conversation"
  asChild
  globals={PHONE_390}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const messages = canvas.getByTestId("public-conversation-messages");
    const [day] = canvas.getAllByTestId("connect-viewer-chat-day");
    const label = day?.querySelector("time");
    await expect(label?.getBoundingClientRect().left).toBeCloseTo(
      messages.getBoundingClientRect().left,
      0,
    );
  }}
>
  {@render screen(conversation)}
</Story>

<Story name="Phone 390, outcome" asChild globals={PHONE_390}>{@render screen(outcome)}</Story>

<Story name="Light mode, whole conversation" asChild parameters={LIGHT}>
  {@render screen(conversation)}
</Story>

<Story name="Light mode, outcome" asChild parameters={LIGHT}
  >{@render screen(outcomeDecided)}</Story
>
