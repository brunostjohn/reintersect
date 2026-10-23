<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { SHEET_CARDS } from "$lib/components/circleChat/primitives/sheetStoryFixtures";
  import RecentConversationRail from "./RecentConversationRail.svelte";
  import RecentConversationRailReorderPlayground from "./RecentConversationRailReorderPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Recent conversation rail",
    component: RecentConversationRail,
    parameters: { layout: "fullscreen" },
  });

  const CARDS = [
    ...SHEET_CARDS,
    ...SHEET_CARDS.slice(0, 3).map((card) => ({ ...card, postId: `${card.postId}-older` })),
  ];
  const LONG_TITLE =
    "Hexclave needs the SSO document before Thursday's kickoff, and Ada asked Theo to confirm who owns the handoff";
  const LONG_TITLE_CARDS = SHEET_CARDS.map((card, index) =>
    index === 0 ? { ...card, title: LONG_TITLE } : card,
  ).slice(0, 5);
  const onopen = fn();

  const openedConversation = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const rail = within(canvasElement);
    const link = canvasElement.querySelector<HTMLAnchorElement>(
      '[data-recent-conversation="hexclave-sso"]',
    );
    if (link === null) throw new Error("The first recent conversation is missing");

    onopen.mockClear();
    await userEvent.click(link);
    await expect(onopen).toHaveBeenCalledWith("hexclave-sso");
    await expect(
      rail.getByRole("navigation", { name: m.circle_chat_views_conversations_list_label() }),
    ).toBeVisible();
  };

  const showsPreview = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const link = canvasElement.querySelector<HTMLAnchorElement>(
      '[data-recent-conversation="hexclave-sso"]',
    );
    if (link === null) throw new Error("The first recent conversation is missing");

    const rail = canvasElement.querySelector("[data-recent-conversation-rail]");
    if (rail === null) throw new Error("The conversation rail is missing");

    await expect(rail).toHaveAttribute("data-expanded", "false");
    await userEvent.hover(rail);
    await expect(rail).toHaveAttribute("data-expanded", "true");
    await userEvent.hover(link);
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText(LONG_TITLE, {}, { timeout: 3000 })).toBeVisible();
    await expect(
      body.getByText("Hexclave asked twice for the SSO doc; Ada handed it to Theo for Thursday."),
    ).toBeVisible();
    await expect(body.getByText(m.common_counts_messages({ count: 5 }))).toBeVisible();
    onopen.mockClear();
    await userEvent.click(body.getByRole("link", { name: LONG_TITLE }));
    await expect(onopen).toHaveBeenCalledTimes(1);
    await expect(onopen).toHaveBeenCalledWith("hexclave-sso");
  };

  const selectedConversationIsCurrent = async ({
    canvasElement,
  }: {
    canvasElement: HTMLElement;
  }) => {
    await expect(
      canvasElement.querySelector('[data-recent-conversation="pricing"]'),
    ).toHaveAttribute("aria-current", "true");
  };

  const loadingIsAccessible = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      m.circle_chat_views_table_loading(),
    );
    await expect(canvasElement.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4);
  };

  const errorIsAccessible = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: m.common_actions_retry() }),
    ).toHaveAttribute("title", m.circle_chat_views_conversations_load_failed());
  };

  const emptyStateHidesRail = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(canvasElement.querySelector("[data-recent-conversation-rail]")).toBeNull();
  };

  const refreshKeepsHoveredOrder = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const rail = canvasElement.querySelector<HTMLElement>("[data-recent-conversation-rail]");
    const reverse = canvasElement.querySelector<HTMLButtonElement>("[data-reorder-data]");
    if (rail === null || reverse === null) throw new Error("The reorder story is incomplete");

    const ids = () =>
      Array.from(rail.querySelectorAll<HTMLElement>("[data-recent-conversation]"), (item) =>
        item.getAttribute("data-recent-conversation"),
      );

    await userEvent.hover(rail);
    const before = ids();
    reverse.click();
    await expect(ids()).toEqual(before);
    await userEvent.unhover(rail);
    await waitFor(() => expect(ids()).toEqual([...before].reverse()));
  };
</script>

<Story asChild name="Twelve conversations, dark">
  <PrimitiveStoryFrame theme="dark">
    <RecentConversationRail cards={CARDS} {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Twelve conversations, light">
  <PrimitiveStoryFrame theme="light">
    <RecentConversationRail cards={CARDS} {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Selected conversation" play={selectedConversationIsCurrent}>
  <PrimitiveStoryFrame theme="dark">
    <RecentConversationRail cards={CARDS} selectedId="pricing" {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Narrow rail with a long title, dark" play={showsPreview}>
  <PrimitiveStoryFrame theme="dark" width="narrow">
    <RecentConversationRail cards={LONG_TITLE_CARDS} selectedId="hexclave-sso" {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Opening a conversation" play={openedConversation}>
  <PrimitiveStoryFrame theme="dark">
    <RecentConversationRail cards={CARDS} {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Loading" play={loadingIsAccessible}>
  <PrimitiveStoryFrame theme="dark">
    <RecentConversationRail cards={[]} state="loading" {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Error" play={errorIsAccessible}>
  <PrimitiveStoryFrame theme="dark">
    <RecentConversationRail cards={[]} state="error" {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Empty" play={emptyStateHidesRail}>
  <PrimitiveStoryFrame theme="dark">
    <RecentConversationRail cards={[]} state="empty" {onopen} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Keeps order while hovered" play={refreshKeepsHoveredOrder}>
  <RecentConversationRailReorderPlayground theme="dark" />
</Story>
