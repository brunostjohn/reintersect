<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import { paneGroupContentWidth } from "$lib/components/agents/panel/paneMotion.svelte";
  import PanePlayground from "./PanePlayground.svelte";
  import { commentIdOf } from "./paneStoryFixtures";
  import { BACKEND } from "./paneStorySpecs";
  import { threadPaneDefaultSize } from "./paneWidth.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane",
    component: PanePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE_TIMEOUT = { timeout: 4000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const paneScroll = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const scroll = canvasElement.querySelector<HTMLElement>("[data-circle-pane-scroll]");

      expect(scroll?.querySelector("[data-vrow-key]")).toBeTruthy();

      return scroll;
    }, SETTLE_TIMEOUT);

  const toTheTop = async (canvasElement: HTMLElement) => {
    const scroll = await paneScroll(canvasElement);

    if (!scroll) return;

    await new Promise((resolve) => setTimeout(resolve, 400));
    scroll.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: -scroll.scrollTop }));
    scroll.scrollTop = 0;
  };

  const jumpToDecision = async ({ canvasElement }: PlayContext) => {
    await toTheTop(canvasElement);

    const jump = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLElement>(
        "[data-pane-header-layout='full'] button[data-circle-pane-decision]",
      );

      expect(button).not.toBeNull();

      return button;
    }, SETTLE_TIMEOUT);

    if (!jump) return;

    await userEvent.click(jump);
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector("[data-navigation-target] [data-circle-pane-decision-card]"),
        ).not.toBeNull(),
      SETTLE_TIMEOUT,
    );
  };

  const jumpToUnloadedDecision = async ({ canvasElement }: PlayContext) => {
    await paneScroll(canvasElement);

    const jump = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLElement>(
        "[data-circle-pane-header][data-pane-header-layout='bar'] button[data-circle-pane-decision]",
      );

      expect(button).not.toBeNull();
      expect(canvasElement.querySelector("[data-circle-pane-decision-card]")).toBeNull();

      return button;
    }, SETTLE_TIMEOUT);

    if (!jump) return;

    await userEvent.click(jump);
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector("[data-navigation-target] [data-circle-pane-decision-card]"),
        ).not.toBeNull(),
      SETTLE_TIMEOUT,
    );
  };

  const expandDecision = async ({ canvasElement }: PlayContext) => {
    const toggle = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLElement>("[data-pane-decision-toggle]");

      expect(button).not.toBeNull();

      return button;
    }, SETTLE_TIMEOUT);

    if (!toggle) return;

    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
  };

  const openHistory = async ({ canvasElement }: PlayContext) => {
    await toTheTop(canvasElement);
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.circle_chat_pane_history_open() }),
    );
    await waitFor(
      () =>
        expect(
          canvasElement.ownerDocument.querySelector("[data-circle-pane-history]"),
        ).not.toBeNull(),
      SETTLE_TIMEOUT,
    );
  };

  const openFromChat = async ({ canvasElement }: PlayContext) => {
    const area = await waitFor(() => {
      const filed = Array.from(
        canvasElement.querySelectorAll<HTMLElement>(
          "[data-testid='circle-chat-scroll'] [data-chat-message]",
        ),
      ).filter((row) => row.querySelector("[data-chat-tag]") !== null);
      const found = filed.at(-1)?.querySelector<HTMLElement>(".group\\/chat-row");

      expect(found).toBeTruthy();

      return found;
    }, SETTLE_TIMEOUT);

    if (!area) return;

    const { left, top } = area.getBoundingClientRect();

    await fireEvent.contextMenu(area, { clientX: left + 48, clientY: top + 12 });
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.circle_chat_stream_action_open_conversation(),
      }),
    );

    const side = await waitFor(() => {
      const found = canvasElement
        .querySelector("[data-circle-pane-host]")
        ?.closest<HTMLElement>("[data-pane]");

      expect(found).toBeTruthy();

      return found;
    }, SETTLE_TIMEOUT);

    if (!side) return;

    await expect(Number(side.style.flexGrow)).toBeCloseTo(
      threadPaneDefaultSize(paneGroupContentWidth(side)),
      0,
    );
  };

  const replyToLatest = async ({ canvasElement }: PlayContext) => {
    const area = await waitFor(() => {
      const rows = canvasElement.querySelectorAll<HTMLElement>("[data-circle-pane-message]");
      const row = rows.item(rows.length - 1);

      expect(row?.querySelector("[data-chat-actions]")).not.toBeNull();

      return row?.querySelector<HTMLElement>(".group\\/pane-row");
    });

    if (!area) return;

    const { left, top } = area.getBoundingClientRect();

    await fireEvent.contextMenu(area, { clientX: left + 48, clientY: top + 12 });
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.common_actions_reply(),
      }),
    );
    await waitFor(() =>
      expect(
        canvasElement.querySelector("[data-circle-pane-message][data-reply-target]"),
      ).not.toBeNull(),
    );
  };

  const messageActions = async ({ canvasElement }: PlayContext) => {
    await toTheTop(canvasElement);

    const own = await waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>(
        `[data-circle-pane-message="${commentIdOf(BACKEND, "w003")}"]`,
      );
      if (row === null) throw new Error("Own pane message is missing");

      return row;
    }, SETTLE_TIMEOUT);
    const other = await waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>(
        `[data-circle-pane-message="${commentIdOf(BACKEND, "w004")}"]`,
      );
      if (row === null) throw new Error("Other pane message is missing");

      return row;
    }, SETTLE_TIMEOUT);

    await userEvent.hover(own);
    await userEvent.click(within(own).getByRole("button", { name: m.common_actions_edit() }));
    await waitFor(() => expect(own.querySelector('[contenteditable="true"]')).not.toBeNull());
    await userEvent.click(
      within(own).getByRole("button", { name: m.circle_chat_stream_edit_cancel() }),
    );

    await userEvent.hover(other);
    await userEvent.click(within(other).getByRole("button", { name: m.common_actions_reply() }));
    await waitFor(() => expect(other.hasAttribute("data-reply-target")).toBe(true));
  };

  const composerWakesAfterSettle = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => {
      const pane = canvasElement.querySelector("[data-circle-pane]");

      expect(pane?.querySelector("[data-composer-placeholder]")).toBeNull();
      expect(pane?.querySelector('[contenteditable="true"]')).not.toBeNull();
    }, SETTLE_TIMEOUT);
  };

  const openColdFromChat = async (context: PlayContext) => {
    await openFromChat(context);
    await waitFor(() => {
      const pane = context.canvasElement.querySelector("[data-circle-pane]");

      expect(pane?.hasAttribute("data-pane-sliding")).toBe(false);
      expect(pane?.querySelector("[data-chat-list-skeleton]")).not.toBeNull();
    }, SETTLE_TIMEOUT);
  };

  const paneMemo = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const memo = canvasElement.querySelector<HTMLElement>("[data-circle-pane] [data-voice-memo]");
      if (memo === null) throw new Error("The pane's voice memo is missing");

      return memo;
    }, SETTLE_TIMEOUT);

  const showsMemoAlsoIn = async ({ canvasElement }: PlayContext) => {
    const memo = await paneMemo(canvasElement);

    await expect(within(memo).getByText(m.voice_memos_also_in())).toBeVisible();
    await expect(memo.querySelectorAll("[data-voice-topic]")).toHaveLength(2);
  };

  const holdsMemoUntilTitlesSettle = async ({ canvasElement }: PlayContext) => {
    const pane = canvasElement.querySelector("[data-circle-pane]");

    await expect(pane?.querySelector("[data-chat-list-skeleton]")).not.toBeNull();
    await expect(pane?.querySelector("[data-voice-memo]")).toBeNull();

    const memo = await paneMemo(canvasElement);

    await expect(memo.querySelector("[data-voice-topic]")).toBeNull();
    await expect(within(memo).queryByText(m.voice_memos_also_in())).toBeNull();
  };
</script>

<Story name="Waiting on you, dark" args={{ theme: "dark", scenario: "waitingOnYou" }} />

<Story name="Waiting on you, light" args={{ theme: "light", scenario: "waitingOnYou" }} />

<Story name="Waiting for an answer, dark" args={{ theme: "dark", scenario: "waitingForAnswer" }} />

<Story
  name="Waiting for an answer, light"
  args={{ theme: "light", scenario: "waitingForAnswer" }}
/>

<Story
  name="Waiting for an answer, phone"
  args={{ theme: "dark", scenario: "waitingForAnswer" }}
  globals={PHONE}
/>

<Story name="Discussing, dark" args={{ theme: "dark", scenario: "discussing" }} />

<Story
  name="Voice memo also in other conversations, dark"
  args={{ theme: "dark", scenario: "discussing", memoTitles: "ready" }}
  play={showsMemoAlsoIn}
/>

<Story
  name="Voice memo also in other conversations, light"
  args={{ theme: "light", scenario: "discussing", memoTitles: "ready" }}
  play={showsMemoAlsoIn}
/>

<Story
  name="Voice memo also in other conversations, phone"
  args={{ theme: "dark", scenario: "discussing", memoTitles: "ready" }}
  globals={PHONE}
  play={showsMemoAlsoIn}
/>

<Story
  name="Voice memo held while its conversation titles load, dark"
  args={{ theme: "dark", scenario: "discussing", memoTitles: "slow" }}
  play={holdsMemoUntilTitlesSettle}
/>

<Story name="Decided with a Decision, dark" args={{ theme: "dark", scenario: "decided" }} />

<Story name="Decided with a Decision, light" args={{ theme: "light", scenario: "decided" }} />

<Story
  name="Decided in the header jumps to the decision, dark"
  args={{ theme: "dark", scenario: "decided" }}
  play={jumpToDecision}
/>

<Story
  name="Decided jumps to a decision that isn't loaded yet, dark"
  args={{ theme: "dark", scenario: "decidedLongAgo" }}
  play={jumpToUnloadedDecision}
/>

<Story
  name="Decision card expanded, dark"
  args={{ theme: "dark", scenario: "decided" }}
  play={expandDecision}
/>

<Story
  name="Decision card expanded, light"
  args={{ theme: "light", scenario: "decided" }}
  play={expandDecision}
/>

<Story name="New agreement, dark" args={{ theme: "dark", scenario: "agreedAgain" }} />

<Story name="New agreement, light" args={{ theme: "light", scenario: "agreedAgain" }} />

<Story
  name="New agreement in the status history, dark"
  args={{ theme: "dark", scenario: "agreedAgain" }}
  play={openHistory}
/>

<Story
  name="Decision, then moved to doing, dark"
  args={{ theme: "dark", scenario: "decidedThenDoing" }}
/>

<Story
  name="Decision, then moved to doing, light"
  args={{ theme: "light", scenario: "decidedThenDoing" }}
/>

<Story
  name="Long history message actions, dark"
  args={{ theme: "dark", scenario: "longHistory" }}
  play={messageActions}
/>

<Story name="Long history, dark" args={{ theme: "dark", scenario: "longHistory" }} />

<Story
  name="Status history, who made each change, dark"
  args={{ theme: "dark", scenario: "longHistory" }}
  play={openHistory}
/>

<Story
  name="Status history, who made each change, light"
  args={{ theme: "light", scenario: "longHistory" }}
  play={openHistory}
/>

<Story
  name="Someone typing, dark"
  args={{ theme: "dark", scenario: "discussing", typers: ["member-mira"] }}
/>

<Story
  name="Someone typing, light"
  args={{ theme: "light", scenario: "discussing", typers: ["member-mira", "member-ada"] }}
/>

<Story
  name="Replying keeps the message highlighted, dark"
  args={{ theme: "dark", scenario: "discussing" }}
  play={replyToLatest}
/>

<Story
  name="Replying keeps the message highlighted, light"
  args={{ theme: "light", scenario: "discussing" }}
  play={replyToLatest}
/>

<Story name="Started as a post, dark" args={{ theme: "dark", scenario: "startedAsPost" }} />

<Story
  name="Opens from the chat at a readable width, dark"
  args={{ theme: "dark", scenario: "discussing", closed: true }}
  play={openFromChat}
/>

<Story
  name="Opens from the chat at a readable width, light"
  args={{ theme: "light", scenario: "discussing", closed: true }}
  play={openFromChat}
/>

<Story
  name="Composer becomes the live editor once the pane settles, dark"
  args={{ theme: "dark", scenario: "discussing" }}
  play={composerWakesAfterSettle}
/>

<Story
  name="Opens from the chat before messages load, still skeleton during the slide, dark"
  args={{ theme: "dark", scenario: "discussing", state: "eventsLoading", closed: true }}
  play={openColdFromChat}
/>

<Story
  name="Opens from the chat before messages load, still skeleton during the slide, light"
  args={{ theme: "light", scenario: "discussing", state: "eventsLoading", closed: true }}
  play={openColdFromChat}
/>

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Loading, light" args={{ theme: "light", state: "loading" }} />

<Story name="Loading, phone" args={{ theme: "dark", state: "loading" }} globals={PHONE} />

<Story
  name="Messages loading under the header, dark"
  args={{ theme: "dark", scenario: "longHistory", state: "eventsLoading" }}
/>

<Story
  name="Messages loading under the header, light"
  args={{ theme: "light", scenario: "longHistory", state: "eventsLoading" }}
/>

<Story
  name="Messages failed under the header, dark"
  args={{ theme: "dark", scenario: "discussing", state: "eventsFailed" }}
/>

<Story
  name="Messages failed under the header, light"
  args={{ theme: "light", scenario: "discussing", state: "eventsFailed" }}
/>

<Story name="Not found, dark" args={{ theme: "dark", state: "notFound" }} />

<Story name="Not found, light" args={{ theme: "light", state: "notFound" }} />

<Story name="Not found, phone" args={{ theme: "dark", state: "notFound" }} globals={PHONE} />

<Story name="Error, dark" args={{ theme: "dark", state: "error" }} />

<Story name="Error, light" args={{ theme: "light", state: "error" }} />

<Story name="Error, phone" args={{ theme: "dark", state: "error" }} globals={PHONE} />

<Story
  name="Phone drawer, dark"
  args={{ theme: "dark", scenario: "waitingOnYou" }}
  globals={PHONE}
/>

<Story name="Phone drawer, light" args={{ theme: "light", scenario: "decided" }} globals={PHONE} />

<Story
  name="Member statuses, dark"
  args={{ theme: "dark", scenario: "discussing", memberStatuses: true }}
/>

<Story
  name="Member statuses, light"
  args={{ theme: "light", scenario: "discussing", memberStatuses: true }}
/>

<Story
  name="Member statuses, phone"
  args={{ theme: "dark", scenario: "discussing", memberStatuses: true }}
  globals={PHONE}
/>
