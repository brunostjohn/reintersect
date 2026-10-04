<script module lang="ts">
  import type { ViewConversation, ViewConversationSummary } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerConversation from "./ViewerConversation.svelte";
  import ViewerIndex from "./ViewerIndex.svelte";
  import ViewerIndexStoryHost from "./ViewerIndexStoryHost.svelte";
  import ViewerRepliesStoryHost from "./ViewerRepliesStoryHost.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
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
    storyHref,
    storyNavigate,
    WORKSPACE_PEER_CIRCLE,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const MULTIPARTY_CIRCLE = {
    ...ACTIVE_CIRCLE,
    peers: [...ACTIVE_CIRCLE.peers, ...WORKSPACE_PEER_CIRCLE.peers],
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
        slack={conversation !== undefined}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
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
      startHref={STORY_HREF}
      navigate={storyNavigate}
    >
      {@render conversationView(CONVERSATION, true)}
    </ViewerShell>
  </ViewerStoryFrame>
</Story>
