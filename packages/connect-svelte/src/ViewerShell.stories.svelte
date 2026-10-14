<script module lang="ts">
  import type { ViewCircle, ViewConversation, ViewConversationSummary } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerAccount from "./ViewerAccount.svelte";
  import ViewerChat from "./ViewerChat.svelte";
  import ViewerChatStoryHost from "./ViewerChatStoryHost.svelte";
  import ViewerConversation from "./ViewerConversation.svelte";
  import ViewerIndex from "./ViewerIndex.svelte";
  import ViewerIndexStoryHost from "./ViewerIndexStoryHost.svelte";
  import ViewerRepliesStoryHost from "./ViewerRepliesStoryHost.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { CHAT_RESOURCES, CHAT_ROWS } from "./viewerChatStoryFixtures";
  import {
    ACTIVE_CIRCLE,
    CONVERSATION,
    CONVERSATION_REPLIES,
    CONVERSATIONS,
    DISCONNECTED_CIRCLE,
    EMPTY_CIRCLE,
    LONG_NAME_CIRCLE,
    PAUSED_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    STORY_START,
    storyHref,
    storyNavigate,
    WORKSPACE_PEER_CIRCLE,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const SMALL_PHONE_VIEWPORT = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const MULTIPARTY_CIRCLE = {
    ...ACTIVE_CIRCLE,
    peers: [...ACTIVE_CIRCLE.peers, ...WORKSPACE_PEER_CIRCLE.peers],
  };
  const SIGNED_IN = {
    displayName: "Aaron Boodman",
    provider: "slack",
    signOutAction: STORY_HREF,
  } as const;
  const SIGNED_IN_LONG = {
    displayName: "Maximiliana Alexandrovna Konstantinopoulou-Whitfield",
    provider: "discord",
    signOutAction: STORY_HREF,
  } as const;
  const ROW_HEIGHT_PX = 32;
  const CHAT_TABS = {
    current: "chat",
    chatHref: STORY_HREF,
    conversationsHref: STORY_HREF,
  } as const;
  const CONVERSATIONS_TABS = { ...CHAT_TABS, current: "conversations" } as const;

  const centre = (element: Element) => {
    const { top, height } = element.getBoundingClientRect();

    return top + height / 2;
  };

  const expectOnWordmarkRow = async (canvasElement: HTMLElement) => {
    const canvas = within(canvasElement);
    const account = canvas.getByTestId("connect-viewer-account");
    const header = canvas.getByRole("banner");

    await expect(header.contains(account)).toBe(true);
    await expect(Math.abs(centre(account) - centre(header))).toBeLessThan(1);
    await expect(
      Math.abs(account.getBoundingClientRect().right - header.getBoundingClientRect().right),
    ).toBeLessThan(1);
    await expect(account.getBoundingClientRect().height).toBeLessThanOrEqual(ROW_HEIGHT_PX);
    await expect(within(account).getByRole("button", { name: "Sign out" })).toBeVisible();

    return account;
  };

  const noop = () => {};

  const { Story } = defineMeta({
    title: "Connect/Viewer/Shell",
    component: ViewerShell,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet index(conversations: ReadonlyArray<ViewConversationSummary> | undefined)}
  <ViewerIndexStoryHost
    conversations={conversations ?? []}
    mode={conversations === undefined ? "pending" : "seeded"}
  >
    {#snippet children(query)}
      <ViewerIndex
        conversations={query}
        restore={null}
        conversationHref={storyHref}
        onAnchor={noop}
      />
    {/snippet}
  </ViewerIndexStoryHost>
{/snippet}

{#snippet conversationView(conversation: ViewConversation | undefined, archived: boolean)}
  <ViewerRepliesStoryHost
    rows={conversation === undefined ? [] : CONVERSATION_REPLIES}
    {conversation}
    mode={conversation === undefined ? "pending" : "seeded"}
  >
    {#snippet children(replies)}
      <ViewerConversation
        {conversation}
        failure={null}
        {replies}
        target={null}
        chatProvider={conversation === undefined ? null : "slack"}
        {archived}
        onRetry={noop}
      />
    {/snippet}
  </ViewerRepliesStoryHost>
{/snippet}

<Story
  asChild
  name="Circle"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Acme");
    await expect(canvas.getByRole("button", { name: /Connected/ })).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toHaveTextContent(
      "Like Acme, your team can turn conversations into decisions agents act on.",
    );
    await expect(canvas.getByText("7 members")).toBeVisible();
    await expect(canvas.getByText("1 decision")).toBeVisible();
    await expect(canvas.getAllByTestId("connect-viewer-cta")).toHaveLength(1);
    await expect(canvas.getByTestId("connect-viewer-conversion-banner").parentElement).toBe(
      canvas.getByTestId("connect-viewer-header").parentElement,
    );
    await expect(canvas.queryByTestId("connect-viewer-disconnected")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

{#snippet chatCircle(circle: ViewCircle, archived: boolean)}
  <ViewerStoryFrame fill {circle}>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      {circle}
      variant="chat"
      tabs={CHAT_TABS}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      <ViewerChatStoryHost rows={CHAT_ROWS} {circle} resources={CHAT_RESOURCES}>
        {#snippet children(chat)}
          <ViewerChat {chat} chatProvider="slack" {archived} />
        {/snippet}
      </ViewerChatStoryHost>
    </ViewerShell>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Chat circle"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByTestId("connect-viewer-circle-bar");

    await expect(within(bar).getByRole("heading", { level: 1 })).toHaveTextContent("Rocicorp");
    await expect(within(bar).getByRole("button", { name: /Connected/ })).toBeVisible();
    await expect(within(bar).getByRole("link", { name: "Chat" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(within(bar).getByRole("link", { name: "Conversations" })).not.toHaveAttribute(
      "aria-current",
    );
    await expect(canvas.queryByTestId("connect-viewer-header")).toBeNull();
    await expect(canvas.getAllByTestId("connect-viewer-cta")).toHaveLength(1);
    await expect(canvas.getByTestId("connect-viewer-chat")).toBeVisible();
  }}
>
  {@render chatCircle(ACTIVE_CIRCLE, false)}
</Story>

<Story
  asChild
  name="Chat circle, archive"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("button", { name: /Disconnected/ })).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-cta")).toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-chat-reply-slot")).toBeNull();
  }}
>
  {@render chatCircle(DISCONNECTED_CIRCLE, true)}
</Story>

<Story
  asChild
  name="Chat circle at phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByTestId("connect-viewer-circle-bar");

    await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
    await expect(canvas.getByTestId("connect-viewer-tabs")).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-chat-reply-slot")).toBeVisible();
  }}
>
  {@render chatCircle(LONG_NAME_CIRCLE, false)}
</Story>

<Story
  asChild
  name="Conversations tab of a chat circle"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tabs = canvas.getByTestId("connect-viewer-tabs");

    await expect(canvas.getByTestId("connect-viewer-header")).toBeVisible();
    await expect(within(tabs).getByRole("link", { name: "Conversations" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(tabs.parentElement).toBe(canvas.getByTestId("connect-viewer-masthead"));
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      tabs={CONVERSATIONS_TABS}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Signed in"
  play={async ({ canvasElement }) => {
    const account = await expectOnWordmarkRow(canvasElement);
    await expect(account).toHaveTextContent("Signed in as Aaron Boodman");
    await expect(within(account).getByText("Signed in as")).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    {#snippet headerEnd()}
      <ViewerAccount account={SIGNED_IN} />
    {/snippet}

    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Signed in at phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const account = await expectOnWordmarkRow(canvasElement);
    await expect(within(account).getByText("Signed in as")).toBeVisible();
    await expect(within(account).getByText("Aaron Boodman")).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    {#snippet headerEnd()}
      <ViewerAccount account={SIGNED_IN} />
    {/snippet}

    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="conversation"
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, false)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Long name signed in on a phone"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const account = await expectOnWordmarkRow(canvasElement);
    const name = within(account).getByText(SIGNED_IN_LONG.displayName);
    await expect(within(account).getByText("Signed in as")).toBeVisible();
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    await expect(account).toHaveTextContent(`Signed in as ${SIGNED_IN_LONG.displayName}`);
  }}
>
  <ViewerStoryFrame>
    {#snippet headerEnd()}
      <ViewerAccount account={SIGNED_IN_LONG} />
    {/snippet}

    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Long name signed in on a small phone"
  globals={SMALL_PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const account = await expectOnWordmarkRow(canvasElement);
    await expect(within(account).getByText("Signed in as")).not.toBeVisible();
    await expect(account).toHaveTextContent(`Signed in as ${SIGNED_IN_LONG.displayName}`);
  }}
>
  <ViewerStoryFrame>
    {#snippet headerEnd()}
      <ViewerAccount account={SIGNED_IN_LONG} />
    {/snippet}

    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Circle in light mode" parameters={LIGHT}>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Circle on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Circle on a phone in light mode" globals={PHONE_VIEWPORT} parameters={LIGHT}>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-header-loading")).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-conversion-banner")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={undefined}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(undefined)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Disconnected archive"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-disconnected")).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-conversion-banner")).toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-cta")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={DISCONNECTED_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Paused connection">
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={PAUSED_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Empty circle"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("connect-viewer-empty")).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={EMPTY_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index([])}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Shared with Slack and another workspace"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId("connect-viewer-conversion-banner"),
    ).toHaveTextContent("Get back to building.");
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={MULTIPARTY_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Long names on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={LONG_NAME_CIRCLE}
      variant="circle"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render index(CONVERSATIONS)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Conversation"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-breadcrumb")).toHaveTextContent(CONVERSATION.title);
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
    await expect(canvas.getAllByTestId("connect-viewer-cta")).toHaveLength(1);
    await expect(canvas.getByTestId("connect-viewer-conversion-banner").parentElement).toBe(
      canvas.getByTestId("connect-viewer-breadcrumb").parentElement,
    );
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="conversation"
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, false)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Conversation in light mode" parameters={LIGHT}>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="conversation"
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, false)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Conversation on a phone"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
    await expect(canvas.getAllByTestId("connect-viewer-cta")).toHaveLength(1);
  }}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="conversation"
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, false)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Conversation on a phone in light mode"
  globals={PHONE_VIEWPORT}
  parameters={LIGHT}
>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={ACTIVE_CIRCLE}
      variant="conversation"
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, false)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Conversation loading">
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={undefined}
      variant="conversation"
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(undefined, false)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>

<Story asChild name="Conversation in an archive on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      circle={DISCONNECTED_CIRCLE}
      variant="conversation"
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, true)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>
