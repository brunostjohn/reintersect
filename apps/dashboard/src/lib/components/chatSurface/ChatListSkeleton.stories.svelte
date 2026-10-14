<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import ChatEndSpaceDmPlayground from "$lib/components/circleChat/chat/ChatEndSpaceDmPlayground.svelte";
  import ChatEndSpacePanePlayground from "$lib/components/circleChat/chat/ChatEndSpacePanePlayground.svelte";
  import ChatEndSpacePlayground from "$lib/components/circleChat/chat/ChatEndSpacePlayground.svelte";
  import ChatListSkeletonPlayground from "./ChatListSkeletonPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat surface/Loading skeleton",
    component: ChatListSkeletonPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 8000 };
  const COMPARED_ROWS = [1, 2, 3];

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  interface Surface {
    readonly root: string;
    readonly scroll: string;
  }

  const CIRCLE: Surface = {
    root: "[data-circle-chat-view]",
    scroll: "[data-testid='circle-chat-scroll']",
  };

  const DM: Surface = { root: "[data-dm-chat]", scroll: "[data-testid='dm-message-scroll']" };

  const PANE: Surface = { root: "[data-circle-pane]", scroll: "[data-circle-pane-scroll]" };

  const find = (scope: ParentNode, selector: string) => {
    const element = scope.querySelector<HTMLElement>(selector);
    if (element === null) throw new Error(`Nothing matches ${selector}`);

    return element;
  };

  const all = (scope: ParentNode, selector: string) => [
    ...scope.querySelectorAll<HTMLElement>(selector),
  ];

  const boxFromEnd = (elements: ReadonlyArray<HTMLElement>, offset: number) => {
    const element = elements.at(-offset);
    if (element === undefined) throw new Error(`No row ${offset} from the end`);

    return element.getBoundingClientRect();
  };

  const fillsFromTheBottom =
    (surface: Surface) =>
    ({ canvasElement }: PlayContext) =>
      waitFor(() => {
        const root = find(canvasElement, surface.root);
        const scroll = find(root, surface.scroll);
        const skeleton = find(root, "[data-chat-list-skeleton]");
        const firstRow = find(skeleton, "[data-chat-skeleton-row]");

        expect(scroll.scrollHeight - scroll.clientHeight).toBeLessThanOrEqual(1);
        expect(
          Math.abs(skeleton.getBoundingClientRect().bottom - scroll.getBoundingClientRect().bottom),
        ).toBeLessThanOrEqual(1);
        expect(firstRow.getBoundingClientRect().top).toBeLessThan(
          skeleton.getBoundingClientRect().top,
        );
      }, SETTLE);

  const alignsWithTheMessages = ({ canvasElement }: PlayContext) =>
    waitFor(() => {
      const skeletonRows = all(
        canvasElement,
        "[data-chat-list-skeleton] [data-chat-skeleton-row='message']",
      );
      const messages = all(
        canvasElement,
        "[data-skeleton-story-layer='messages'] [data-chat-message]",
      );

      for (const offset of COMPARED_ROWS) {
        const skeletonBox = boxFromEnd(skeletonRows, offset);
        const messageBox = boxFromEnd(messages, offset);

        expect(Math.abs(skeletonBox.top - messageBox.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(skeletonBox.bottom - messageBox.bottom)).toBeLessThanOrEqual(1);
      }
    }, SETTLE);
</script>

<Story asChild name="Circle chat, dark" play={fillsFromTheBottom(CIRCLE)}>
  <ChatEndSpacePlayground theme="dark" state="loading" />
</Story>

<Story asChild name="Circle chat, light" play={fillsFromTheBottom(CIRCLE)}>
  <ChatEndSpacePlayground theme="light" state="loading" />
</Story>

<Story asChild name="Circle chat, phone" globals={PHONE} play={fillsFromTheBottom(CIRCLE)}>
  <ChatEndSpacePlayground theme="dark" state="loading" />
</Story>

<Story asChild name="DM, dark" play={fillsFromTheBottom(DM)}>
  <ChatEndSpaceDmPlayground theme="dark" state="loading" />
</Story>

<Story asChild name="DM, light" play={fillsFromTheBottom(DM)}>
  <ChatEndSpaceDmPlayground theme="light" state="loading" />
</Story>

<Story asChild name="DM, phone" globals={PHONE} play={fillsFromTheBottom(DM)}>
  <ChatEndSpaceDmPlayground theme="dark" state="loading" />
</Story>

<Story asChild name="Conversation pane, dark" play={fillsFromTheBottom(PANE)}>
  <ChatEndSpacePanePlayground theme="dark" state="eventsLoading" />
</Story>

<Story asChild name="Conversation pane, light" play={fillsFromTheBottom(PANE)}>
  <ChatEndSpacePanePlayground theme="light" state="eventsLoading" />
</Story>

<Story asChild name="Conversation pane, phone" globals={PHONE} play={fillsFromTheBottom(PANE)}>
  <ChatEndSpacePanePlayground theme="dark" state="eventsLoading" />
</Story>

<Story name="Skeleton then messages, dark" args={{ theme: "dark", mode: "skeleton" }} />

<Story name="Skeleton then messages, light" args={{ theme: "light", mode: "skeleton" }} />

<Story
  name="Skeleton then messages, phone"
  args={{ theme: "dark", mode: "skeleton" }}
  globals={PHONE}
/>

<Story
  name="Skeleton over messages, rows line up"
  args={{ theme: "dark", mode: "overlay" }}
  play={alignsWithTheMessages}
/>
