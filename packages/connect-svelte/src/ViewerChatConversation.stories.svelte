<script module lang="ts">
  import type { ViewChatRow, ViewCircle, ViewConversation, ViewerQueryFailure } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerChatConversation from "./ViewerChatConversation.svelte";
  import ViewerChatStoryHost from "./ViewerChatStoryHost.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import {
    CHAT_CONVERSATION,
    CHAT_RESOURCES,
    CONVERSATION_CHAT_ROWS,
    DECIDED_CHAT_CONVERSATION,
    MANY_CHAT_ROWS,
  } from "./viewerChatStoryFixtures";
  import {
    ACTIVE_CIRCLE,
    DISCONNECTED_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    STORY_START,
    storyNavigate,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const STANDS = "Rocicorp ships the fix in 0.25.1; we turn the flag on in staging first.";
  const noop = () => {};

  interface ConversationStory {
    readonly conversation?: ViewConversation;
    readonly failure?: ViewerQueryFailure | null;
    readonly rows?: ReadonlyArray<ViewChatRow>;
    readonly mode?: StoryMode;
    readonly circle?: ViewCircle;
    readonly archived?: boolean;
    readonly whereStands?: string | null;
    readonly withStatus?: boolean;
  }

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat conversation",
    component: ViewerChatConversation,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet statusChip()}
  <span class="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
    In progress
  </span>
{/snippet}

{#snippet conversationStory({
  conversation,
  failure = null,
  rows = CONVERSATION_CHAT_ROWS,
  mode = "seeded",
  circle = ACTIVE_CIRCLE,
  archived = false,
  whereStands = null,
  withStatus = false,
}: ConversationStory)}
  <ViewerStoryFrame {circle}>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      {circle}
      variant="conversation"
      title={conversation?.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      <ViewerChatStoryHost {rows} {mode} {circle} entry="start" resources={CHAT_RESOURCES}>
        {#snippet children(chat)}
          <ViewerChatConversation
            {conversation}
            {failure}
            {chat}
            chatProvider="slack"
            {archived}
            {whereStands}
            status={withStatus ? statusChip : undefined}
            onRetry={noop}
          />
        {/snippet}
      </ViewerChatStoryHost>
    </ViewerShell>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Populated"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Cache stalls after the TTL sweep",
    );
    await expect(canvas.getByText("Started by Aaron Boodman")).toBeVisible();
    await expect(canvas.getAllByTestId("connect-viewer-chat-row")).toHaveLength(3);
    await expect(canvas.queryByTestId("connect-viewer-chat-topic")).toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-chat-conversation-stands")).toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-chat-conversation-status")).toBeNull();
    await expect(canvas.getByTestId("connect-viewer-chat-reply-slot")).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: CHAT_CONVERSATION })}
</Story>

<Story
  asChild
  name="With a Decision"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("region", { name: "Decision" })).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: DECIDED_CHAT_CONVERSATION })}
</Story>

<Story
  asChild
  name="Where it stands and status, once they're shared"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("connect-viewer-chat-conversation-stands")).toHaveTextContent(
      STANDS,
    );
    await expect(canvas.getByTestId("connect-viewer-chat-conversation-status")).toBeVisible();
  }}
>
  {@render conversationStory({
    conversation: CHAT_CONVERSATION,
    whereStands: STANDS,
    withStatus: true,
  })}
</Story>

<Story
  asChild
  name="Many messages"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/\(1\)$/)).toBeVisible();
    await expect(
      within(canvasElement).queryByTestId("connect-viewer-chat-reply-slot"),
    ).toBeNull();
  }}
>
  {@render conversationStory({ conversation: CHAT_CONVERSATION, rows: MANY_CHAT_ROWS })}
</Story>

<Story
  asChild
  name="No messages"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("No messages yet. New ones show up here as they're sent."),
    ).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: CHAT_CONVERSATION, rows: [] })}
</Story>

<Story
  asChild
  name="Loading"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId("connect-viewer-conversation-loading"),
    ).toBeVisible();
  }}
>
  {@render conversationStory({ mode: "pending" })}
</Story>

<Story
  asChild
  name="Messages loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-chat-loading")).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: CHAT_CONVERSATION, mode: "pending" })}
</Story>

<Story
  asChild
  name="Messages failed"
  play={async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Couldn't load the chat.")).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: CHAT_CONVERSATION, mode: "failed" })}
</Story>

<Story
  asChild
  name="Failed"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("Couldn't load this conversation."),
    ).toBeVisible();
  }}
>
  {@render conversationStory({ failure: "failed", mode: "pending" })}
</Story>

<Story
  asChild
  name="Not shared"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("This conversation isn't shared here."),
    ).toBeVisible();
  }}
>
  {@render conversationStory({ failure: "missing", mode: "pending" })}
</Story>

<Story
  asChild
  name="Archive"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByTestId("connect-viewer-chat-reply-slot"),
    ).toBeNull();
  }}
>
  {@render conversationStory({
    conversation: CHAT_CONVERSATION,
    circle: DISCONNECTED_CIRCLE,
    archived: true,
  })}
</Story>

<Story
  asChild
  name="Phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const scroller = within(canvasElement).getByTestId("connect-viewer-story-scroller");

    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    await expect(within(scroller).getByRole("heading", { level: 1 })).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: DECIDED_CHAT_CONVERSATION })}
</Story>
