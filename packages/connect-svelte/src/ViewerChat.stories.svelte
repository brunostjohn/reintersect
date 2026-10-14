<script module lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { ViewChatRow, ViewCircle } from "./types";
  import type { StoryMode } from "./viewerStoryPaging";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ViewerChat from "./ViewerChat.svelte";
  import ViewerChatStoryHost from "./ViewerChatStoryHost.svelte";
  import ViewerShell from "./ViewerShell.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import {
    CHAT_RESOURCES,
    CHAT_ROWS,
    GIF_MESSAGE,
    MANY_CHAT_ROWS,
    MANY_CHAT_TARGET,
    OPENING_MESSAGE,
  } from "./viewerChatStoryFixtures";
  import {
    ACTIVE_CIRCLE,
    DISCONNECTED_CIRCLE,
    STORY_BACKEND_URL,
    STORY_HREF,
    STORY_START,
    storyNavigate,
    WORKSPACE_PEER_CIRCLE,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const TABS = { current: "chat", chatHref: STORY_HREF, conversationsHref: STORY_HREF } as const;
  const SCROLLER = "[data-testid='connect-viewer-chat-scroller']";
  const FADE = "[data-testid='connect-viewer-chat-fade']";
  const FLASH = /^connect-viewer-permalink-(?:flash|settle)$/u;

  interface ChatStory {
    readonly rows?: ReadonlyArray<ViewChatRow>;
    readonly mode?: StoryMode;
    readonly target?: string | null;
    readonly circle?: ViewCircle;
    readonly chatProvider?: ConnectChatProvider | null;
    readonly archived?: boolean;
  }

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const atEnd = (canvasElement: HTMLElement) => {
    const scroller = canvasElement.querySelector<HTMLElement>(SCROLLER);
    if (scroller === null) return false;

    return scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 2;
  };

  const settled = (canvasElement: HTMLElement) => {
    const list = canvasElement.querySelector("[data-viewer-list]");

    return (
      list?.getAttribute("data-viewer-layout") === "virtual" &&
      list.getAttribute("aria-busy") === "false"
    );
  };

  const landedAtEnd = (canvasElement: HTMLElement) =>
    settled(canvasElement) && atEnd(canvasElement);

  const fadeShown = (canvasElement: HTMLElement) =>
    canvasElement.querySelector(FADE)?.hasAttribute("data-scrolled") === true;

  const inScroller = (canvasElement: HTMLElement, row: Element) => {
    const scroller = canvasElement.querySelector<HTMLElement>(SCROLLER);
    if (scroller === null) return false;

    const frame = scroller.getBoundingClientRect();
    const box = row.getBoundingClientRect();

    return box.top >= frame.top && box.bottom <= frame.bottom;
  };

  const linkedRow = (canvasElement: HTMLElement) => {
    const row = canvasElement.querySelector(`#chat-${MANY_CHAT_TARGET}`);
    if (row === null) throw new Error("The linked message is not on the page");

    return row;
  };

  const playLinked = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(settled(canvasElement)).toBe(true));

    const row = linkedRow(canvasElement);
    const wash = row.querySelector("[data-permalink-wash]") ?? row;

    await expect(row).toHaveAttribute("data-permalink-target", "");
    await expect(inScroller(canvasElement, row)).toBe(true);
    await expect(getComputedStyle(wash).animationName).toMatch(FLASH);
    await waitFor(() => expect(fadeShown(canvasElement)).toBe(true));
    await expect(
      within(canvasElement).queryByTestId("connect-viewer-chat-message-missing"),
    ).toBeNull();
  };

  const playScrolled = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(landedAtEnd(canvasElement)).toBe(true));
    await waitFor(() => expect(fadeShown(canvasElement)).toBe(true));
    await expect(canvasElement.querySelector(FADE)).toHaveAttribute("aria-hidden", "true");

    canvasElement.querySelector<HTMLElement>(SCROLLER)?.scrollTo({ top: 0 });

    await waitFor(() => expect(fadeShown(canvasElement)).toBe(false));
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat",
    component: ViewerChat,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet chatStory({
  rows = CHAT_ROWS,
  mode = "seeded",
  target = null,
  circle = ACTIVE_CIRCLE,
  chatProvider = "slack",
  archived = false,
}: ChatStory)}
  <ViewerStoryFrame fill {circle}>
    <ViewerShell
      backendUrl={STORY_BACKEND_URL}
      {circle}
      variant="chat"
      tabs={TABS}
      homeHref={STORY_HREF}
      start={STORY_START}
      navigate={storyNavigate}
    >
      <ViewerChatStoryHost {rows} {mode} {circle} around={target} resources={CHAT_RESOURCES}>
        {#snippet children(chat)}
          <ViewerChat {chat} {target} {chatProvider} {archived} />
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

    await waitFor(() => expect(landedAtEnd(canvasElement)).toBe(true));
    await expect(
      canvasElement.querySelector(`[data-message-id='${GIF_MESSAGE.messageId}']`),
    ).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-circle-bar")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Chat" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      canvas.getByText("Reply in Slack. Your message shows up here under your name."),
    ).toBeVisible();

    canvasElement.querySelector<HTMLElement>(SCROLLER)?.scrollTo({ top: 0 });

    await waitFor(() => expect(canvas.getByTestId("connect-viewer-chat-anchor")).toBeVisible());
    await expect(canvas.getAllByTestId("connect-viewer-chat-day").length).toBeGreaterThan(0);
    await expect(canvas.getByTestId("connect-viewer-chat-album")).toHaveAttribute(
      "data-album",
      "trio",
    );
  }}
>
  {@render chatStory({})}
</Story>

<Story asChild name="Linked message" play={playLinked}>
  {@render chatStory({ rows: MANY_CHAT_ROWS, target: MANY_CHAT_TARGET })}
</Story>

<Story asChild name="Linked message (light)" parameters={LIGHT} play={playLinked}>
  {@render chatStory({ rows: MANY_CHAT_ROWS, target: MANY_CHAT_TARGET })}
</Story>

<Story asChild name="Linked message on a phone" globals={PHONE_VIEWPORT} play={playLinked}>
  {@render chatStory({ rows: MANY_CHAT_ROWS, target: MANY_CHAT_TARGET })}
</Story>

<Story asChild name="Scrolled under the circle bar" play={playScrolled}>
  {@render chatStory({})}
</Story>

<Story asChild name="Scrolled under the circle bar (light)" parameters={LIGHT} play={playScrolled}>
  {@render chatStory({})}
</Story>

<Story
  asChild
  name="Linked message not available"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("The linked message isn't available here."),
    ).toBeVisible();
    await waitFor(() => expect(landedAtEnd(canvasElement)).toBe(true));
  }}
>
  {@render chatStory({ target: "message_gone" })}
</Story>

<Story
  asChild
  name="Reply jumps to its original"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(landedAtEnd(canvasElement)).toBe(true));
    canvasElement.querySelector<HTMLElement>(SCROLLER)?.scrollTo({ top: 0 });
    await userEvent.click(
      await canvas.findByRole("link", { name: /^Jump to Aaron Boodman's message/ }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector(`#chat-${OPENING_MESSAGE.messageId}`)).toHaveAttribute(
        "data-permalink-target",
        "",
      ),
    );
  }}
>
  {@render chatStory({})}
</Story>

<Story
  asChild
  name="Many messages"
  play={async ({ canvasElement }) => {
    const scroller = canvasElement.querySelector<HTMLElement>(SCROLLER);

    await waitFor(() => expect(within(canvasElement).getByText(/\(140\)$/)).toBeVisible(), {
      timeout: 4000,
    });
    await waitFor(() => expect(landedAtEnd(canvasElement)).toBe(true));
    scroller?.scrollTo({ top: 0 });
    await waitFor(
      () => expect(within(canvasElement).getByText(/\(118\)$/)).toBeInTheDocument(),
      { timeout: 4000 },
    );
  }}
>
  {@render chatStory({ rows: MANY_CHAT_ROWS, mode: "fetched" })}
</Story>

<Story
  asChild
  name="Empty"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("No messages yet. New ones show up here as they're sent."),
    ).toBeVisible();
  }}
>
  {@render chatStory({ rows: [] })}
</Story>

<Story
  asChild
  name="Loading"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("connect-viewer-chat-loading")).toBeVisible();
  }}
>
  {@render chatStory({ mode: "pending" })}
</Story>

<Story
  asChild
  name="Failed"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Couldn't load the chat.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
  }}
>
  {@render chatStory({ mode: "failed" })}
</Story>

<Story
  asChild
  name="Archive"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("connect-viewer-chat-reply-slot")).toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-cta")).toBeNull();
  }}
>
  {@render chatStory({ circle: DISCONNECTED_CIRCLE, archived: true })}
</Story>

<Story
  asChild
  name="Discord channel"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Reply in Discord. Your message shows up here under your name.",
      ),
    ).toBeVisible();
  }}
>
  {@render chatStory({ chatProvider: "discord" })}
</Story>

<Story
  asChild
  name="Another workspace"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Messages from your workspace show up here under each author's name.",
      ),
    ).toBeVisible();
  }}
>
  {@render chatStory({ circle: WORKSPACE_PEER_CIRCLE, chatProvider: null })}
</Story>

<Story
  asChild
  name="Phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scroller = canvasElement.querySelector<HTMLElement>(SCROLLER);

    await waitFor(() => expect(landedAtEnd(canvasElement)).toBe(true));
    await expect(canvas.getByTestId("connect-viewer-tabs")).toBeVisible();
    await expect(canvas.getByTestId("connect-viewer-chat-reply-slot")).toBeVisible();
    await expect(scroller?.scrollWidth).toBeLessThanOrEqual(scroller?.clientWidth ?? 0);
  }}
>
  {@render chatStory({})}
</Story>
