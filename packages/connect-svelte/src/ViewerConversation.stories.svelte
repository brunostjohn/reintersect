<script module lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type {
    ViewConversation,
    ViewerHashTarget,
    ViewerQueryFailure,
    ViewReplyRow,
  } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import ViewerConversation from "./ViewerConversation.svelte";
  import ViewerRepliesStoryHost from "./ViewerRepliesStoryHost.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { CALL_THREAD, CALLS_CONVERSATION } from "./viewerCallFixtures";
  import {
    CONVERSATION,
    CONVERSATION_REPLIES,
    LONG_CONVERSATION,
    LONG_REPLIES,
    MARA_REPLY,
    QUIET_CONVERSATION,
    UNRENDERABLE_CONVERSATION,
  } from "./viewerStoryFixtures";
  import { PAGED_REPLIES } from "./viewerStoryPaging";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const ROW = (id: string) => `[data-vrow-key='${id}']`;
  const noop = () => {};

  interface ConversationStory {
    readonly conversation?: ViewConversation;
    readonly failure?: ViewerQueryFailure | null;
    readonly rows?: ReadonlyArray<ViewReplyRow>;
    readonly mode?: StoryMode;
    readonly target?: ViewerHashTarget | null;
    readonly archived?: boolean;
    readonly chatProvider?: ConnectChatProvider | null;
    readonly includeReplies?: boolean;
    readonly composer?: boolean;
  }

  const scrollStory = (canvasElement: HTMLElement, edge: "start" | "end") => {
    const scroller = canvasElement.querySelector<HTMLElement>(
      "[data-testid='connect-viewer-story-scroller']",
    );

    scroller?.scrollTo({ top: edge === "end" ? scroller.scrollHeight : 0 });
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Conversation",
    component: ViewerConversation,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet conversationStory({
  conversation,
  failure = null,
  rows = [],
  mode = "seeded",
  target = null,
  archived = false,
  chatProvider = "slack",
  includeReplies = true,
  composer = true,
}: ConversationStory)}
  <ViewerStoryFrame>
    <ViewerRepliesStoryHost
      {rows}
      {conversation}
      {mode}
      around={target?.kind === "reply" ? target.replyId : null}
    >
      {#snippet children(replies)}
        <ViewerConversation
          {conversation}
          {failure}
          replies={includeReplies ? replies : null}
          {composer}
          {target}
          {chatProvider}
          {archived}
          onRetry={noop}
        />
      {/snippet}
    </ViewerRepliesStoryHost>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Populated with external and member authors"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(CONVERSATION.title);
    await expect(canvas.getByText("2 replies")).toBeVisible();
    await expect(canvas.getAllByRole("list", { name: "Reactions" }).length).toBeGreaterThan(0);
    await expect(canvas.getByLabelText("👍, 2 reactions")).toBeVisible();
    await expect(canvasElement.querySelector("file[data-id='file_report']")).not.toBeNull();
    await expect(canvas.getByText("From #rocicorp-partners in Slack")).toBeVisible();
    const decision = canvas.getByRole("region", { name: "Decision" });
    await expect(decision).toBeVisible();
    await expect(within(decision).getByText(/We enable the flag on staging first/)).toBeVisible();
    await expect(within(decision).getByText("Owned by Mara Quinn, Aaron Boodman")).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-composer-slot")).toHaveTextContent(
      "Reply in Slack.",
    );
    await expect(canvas.queryByRole("textbox")).toBeNull();
  }}
>
  {@render conversationStory({ conversation: CONVERSATION, rows: CONVERSATION_REPLIES })}
</Story>

<Story
  asChild
  name="Calls under the post"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const calls = canvas.getByRole("region", { name: "Meetings (5)" });
    await expect(within(calls).getAllByTestId("connect-viewer-call")).toHaveLength(5);
    await expect(within(calls).getAllByRole("link", { name: "Join" })).toHaveLength(2);
    await expect(canvas.getByText("started a meeting")).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: CALLS_CONVERSATION, rows: CALL_THREAD })}
</Story>

<Story
  asChild
  name="Long conversation with threads and events"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(`${LONG_CONVERSATION.replyCount} replies`)).toBeVisible();
    await expect(
      canvasElement.querySelector("#reply-reply_long_1_a"),
    ).not.toBeNull();
    await expect(canvas.getAllByText("(edited)").length).toBeGreaterThan(0);
    await waitFor(
      () => {
        scrollStory(canvasElement, "end");
        expect(canvas.getAllByTestId("connect-viewer-event").length).toBeGreaterThan(0);
      },
      { timeout: 8000 },
    );
  }}
>
  {@render conversationStory({ conversation: LONG_CONVERSATION, rows: LONG_REPLIES })}
</Story>

<Story
  asChild
  name="Permalink to a subreply deep in the thread"
  play={async ({ canvasElement }) => {
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector(`${ROW("reply_long_33_a")}[data-permalink-target]`),
        ).not.toBeNull(),
      { timeout: 5000 },
    );
    await expect(canvasElement.querySelector("[data-viewer-veil]")).toBeNull();
  }}
>
  {@render conversationStory({
    conversation: LONG_CONVERSATION,
    rows: PAGED_REPLIES,
    mode: "fetched",
    target: { kind: "reply", replyId: "reply_long_33_a" },
  })}
</Story>

<Story
  asChild
  name="Pages newer and older replies around a permalink"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("[data-permalink-target]")).not.toBeNull(), {
      timeout: 5000,
    });
    scrollStory(canvasElement, "start");
    await waitFor(() => expect(canvasElement.querySelector(ROW("reply_long_14"))).not.toBeNull(), {
      timeout: 5000,
    });
  }}
>
  {@render conversationStory({
    conversation: LONG_CONVERSATION,
    rows: PAGED_REPLIES,
    mode: "fetched",
    target: { kind: "reply", replyId: "reply_long_20" },
  })}
</Story>

<Story
  asChild
  name="Permalink that no longer exists"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("The linked reply is no longer available.", undefined, {
        timeout: 5000,
      }),
    ).toBeVisible();
    await expect(canvasElement.querySelector(ROW("reply_long_0"))).not.toBeNull();
  }}
>
  {@render conversationStory({
    conversation: LONG_CONVERSATION,
    rows: PAGED_REPLIES,
    mode: "fetched",
    target: { kind: "reply", replyId: "reply_gone" },
  })}
</Story>

<Story
  asChild
  name="Body that cannot render"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Couldn't show this conversation.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: UNRENDERABLE_CONVERSATION })}
</Story>

<Story
  asChild
  name="No replies yet"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/replies?$/)).toBeNull();
    await expect(canvasElement.querySelector("#decision")).toBeNull();
    await expect(canvas.getByTestId("connect-viewer-composer-slot")).toBeVisible();
  }}
>
  {@render conversationStory({ conversation: QUIET_CONVERSATION })}
</Story>

<Story
  asChild
  name="Replies loading"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId("connect-viewer-replies-loading"),
    ).toBeInTheDocument();
    await expect(within(canvasElement).queryByTestId("connect-viewer-composer-slot")).toBeNull();
  }}
>
  {@render conversationStory({ conversation: LONG_CONVERSATION, mode: "pending" })}
</Story>

<Story
  asChild
  name="Replies failed to load"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Couldn't load this conversation.")).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      LONG_CONVERSATION.title,
    );
  }}
>
  {@render conversationStory({ conversation: LONG_CONVERSATION, mode: "failed" })}
</Story>

<Story
  asChild
  name="Archived"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-viewer-composer-slot")).toBeNull();
  }}
>
  {@render conversationStory({
    conversation: CONVERSATION,
    rows: CONVERSATION_REPLIES,
    archived: true,
  })}
</Story>

<Story
  asChild
  name="Loading"
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
  }}
>
  {@render conversationStory({ mode: "pending" })}
</Story>

<Story
  asChild
  name="Error"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Couldn't load this conversation.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
  }}
>
  {@render conversationStory({ failure: "failed", mode: "pending" })}
</Story>

<Story
  asChild
  name="Not part of this circle"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("This conversation isn't shared here.")).toBeVisible();
  }}
>
  {@render conversationStory({ failure: "missing", mode: "pending" })}
</Story>

<Story
  asChild
  name="Phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const slot = within(canvasElement).getByTestId("connect-viewer-composer-slot");
    await expect(slot).toBeVisible();
    await expect(within(slot).queryByRole("link")).toBeNull();
  }}
>
  {@render conversationStory({ conversation: CONVERSATION, rows: CONVERSATION_REPLIES })}
</Story>

<Story
  asChild
  name="Public: no replies"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(CONVERSATION.title);
    await expect(canvas.getByRole("region", { name: "Decision" })).toBeVisible();
    await expect(canvas.getByLabelText("👍, 2 reactions")).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Activity" })).toBeNull();
    await expect(canvas.queryByRole("separator")).toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-composer-slot")).toBeNull();
  }}
>
  {@render conversationStory({
    conversation: CONVERSATION,
    chatProvider: null,
    includeReplies: false,
    composer: false,
  })}
</Story>

<Story
  asChild
  name="Public: replies, no composer"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Activity" })).toBeVisible();
    await expect(canvas.getByText("2 replies")).toBeVisible();
    await expect(canvasElement.querySelector(ROW(MARA_REPLY.id))).not.toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-composer-slot")).toBeNull();
  }}
>
  {@render conversationStory({
    conversation: CONVERSATION,
    rows: CONVERSATION_REPLIES,
    chatProvider: null,
    composer: false,
  })}
</Story>

<Story asChild name="Permalink on a phone" globals={PHONE_VIEWPORT}>
  {@render conversationStory({
    conversation: LONG_CONVERSATION,
    rows: PAGED_REPLIES,
    mode: "fetched",
    target: { kind: "reply", replyId: "reply_long_25" },
  })}
</Story>
