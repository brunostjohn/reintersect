<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor } from "storybook/test";
  import ChatEndSpaceDmPlayground from "./ChatEndSpaceDmPlayground.svelte";
  import ChatEndSpacePanePlayground from "./ChatEndSpacePanePlayground.svelte";
  import ChatEndSpacePlayground from "./ChatEndSpacePlayground.svelte";
  import { CHAT_TYPING_SLOT_PX } from "./ChatTypingSlot.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Chat end space",
    component: ChatEndSpacePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 8000 };
  const QUIET_FRAMES = 30;
  const REPLY_CHIP_PX = 36;
  const SCROLLED_UP_PX = 240;
  const LAST_ROW = "[data-vrow-key]";
  const REPLY_ACTION = `[data-chat-actions] button[aria-label="${m.common_actions_reply()}"]`;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  interface Surface {
    readonly root: string;
    readonly scroll: string;
    readonly message: string;
  }

  interface TypingPlay {
    readonly surface: Surface;
    readonly scrolledUp?: boolean;
  }

  interface Quiet {
    readonly read: () => string;
    readonly deadline: number;
    readonly sample?: string;
    readonly frames?: number;
  }

  const CIRCLE: Surface = {
    root: "[data-circle-chat-view]",
    scroll: "[data-testid='circle-chat-scroll']",
    message: "[data-chat-message]",
  };

  const DM: Surface = {
    root: "[data-dm-chat]",
    scroll: "[data-testid='dm-message-scroll']",
    message: "[data-chat-message]",
  };

  const PANE: Surface = {
    root: "[data-circle-pane]",
    scroll: "[data-circle-pane-scroll]",
    message: "[data-circle-pane-message]",
  };

  const bottomOf = (element: Element | null | undefined) =>
    element?.getBoundingClientRect().bottom ?? Number.NaN;

  const topOf = (element: Element | null | undefined) =>
    element?.getBoundingClientRect().top ?? Number.NaN;

  const find = (scope: ParentNode, selector: string) => {
    const element = scope.querySelector<HTMLElement>(selector);
    if (element === null) throw new Error(`Nothing matches ${selector}`);

    return element;
  };

  const last = (scope: ParentNode, selector: string) => {
    const element = [...scope.querySelectorAll<HTMLElement>(selector)].at(-1);
    if (element === undefined) throw new Error(`Nothing matches ${selector}`);

    return element;
  };

  const box = (element: Element) => {
    const { top, left, width, height } = element.getBoundingClientRect();

    return { top, left, width, height };
  };

  const measure = (canvasElement: HTMLElement, surface: Surface) => {
    const root = find(canvasElement, surface.root);
    const scroll = find(root, surface.scroll);
    const row = box(last(root, LAST_ROW));
    const composer = box(find(root, "[data-chat-composer]"));

    return {
      scrollHeight: scroll.scrollHeight,
      scrollTop: scroll.scrollTop,
      fromEnd: scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight,
      gap: composer.top - (row.top + row.height),
      row,
      composer,
    };
  };

  const skeletonGap = (canvasElement: HTMLElement, surface: Surface) => {
    const root = find(canvasElement, surface.root);
    const skeleton = find(root, "[data-chat-list-skeleton]");

    return topOf(find(root, "[data-chat-composer]")) - bottomOf(skeleton.lastElementChild);
  };

  const skeletonRestsOnTheSlot =
    (surface: Surface) =>
    ({ canvasElement }: PlayContext) =>
      waitFor(
        () =>
          expect(
            Math.abs(skeletonGap(canvasElement, surface) - CHAT_TYPING_SLOT_PX),
          ).toBeLessThanOrEqual(1),
        SETTLE,
      );

  const skeletonClearsTheComposer =
    (surface: Surface) =>
    ({ canvasElement }: PlayContext) =>
      waitFor(
        () =>
          expect(skeletonGap(canvasElement, surface)).toBeGreaterThanOrEqual(
            CHAT_TYPING_SLOT_PX - 1,
          ),
        SETTLE,
      );

  const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

  const quiet = async ({ read, deadline, sample = "", frames = 0 }: Quiet): Promise<void> => {
    if (frames >= QUIET_FRAMES) return;
    if (performance.now() > deadline) throw new Error("The list never settled");

    await nextFrame();

    const next = read();

    await quiet({ read, deadline, sample: next, frames: next === sample ? frames + 1 : 0 });
  };

  const settled = async (canvasElement: HTMLElement, surface: Surface) => {
    await quiet({
      read: () => JSON.stringify(measure(canvasElement, surface)),
      deadline: performance.now() + SETTLE.timeout,
    });

    return measure(canvasElement, surface);
  };

  const restsOnTheSlot = (canvasElement: HTMLElement, surface: Surface) =>
    waitFor(() => {
      const { fromEnd, gap } = measure(canvasElement, surface);

      expect(Math.abs(fromEnd)).toBeLessThanOrEqual(1);
      expect(Math.abs(gap - CHAT_TYPING_SLOT_PX)).toBeLessThanOrEqual(1);
    }, SETTLE);

  const loaded = async (canvasElement: HTMLElement, surface: Surface) => {
    await restsOnTheSlot(canvasElement, surface);

    const root = find(canvasElement, surface.root);

    await waitFor(() => find(last(root, surface.message), "[data-chat-actions]"), SETTLE);

    return root;
  };

  const press = (canvasElement: HTMLElement, control: "start" | "stop") =>
    userEvent.click(find(canvasElement, `[data-chat-end-space-control="${control}"]`));

  const sighting = (element: Element) => ({
    box: box(element),
    running: element.getAnimations({ subtree: true }).length,
    opacity: getComputedStyle(element).opacity,
    transform: getComputedStyle(element).transform,
  });

  const firstSight = (scope: Element, selector: string) =>
    new Promise<ReturnType<typeof sighting>>((resolve) => {
      const observer = new MutationObserver(() => {
        const found = scope.querySelector(selector);
        if (found === null) return;

        observer.disconnect();
        resolve(sighting(found));
      });

      observer.observe(scope, { childList: true, subtree: true });
    });

  const nothingCovered = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => {
        const latest = [...canvasElement.querySelectorAll("[data-chat-message]")].at(-1);
        const typing = canvasElement.querySelector("[data-chat-typing-slot]");
        const composer = canvasElement.querySelector("[data-circle-chat-composer-overlay] section");

        expect(canvasElement.querySelector("[data-typing-row]")).not.toBeNull();
        expect(bottomOf(latest)).toBeLessThanOrEqual(topOf(typing) + 1);
        expect(bottomOf(typing)).toBeLessThanOrEqual(topOf(composer) + 1);
      },
      { timeout: 8000 },
    );
  };

  const typingMovesNothing =
    ({ surface, scrolledUp = false }: TypingPlay) =>
    async ({ canvasElement }: PlayContext) => {
      const root = await loaded(canvasElement, surface);
      const slot = find(root, "[data-chat-typing-slot]");

      if (scrolledUp) find(root, surface.scroll).scrollTop -= SCROLLED_UP_PX;

      await press(canvasElement, "stop");

      const before = await settled(canvasElement, surface);
      const slotBefore = box(slot);
      const arrival = firstSight(slot, "[data-typing-row]");

      await press(canvasElement, "start");
      await waitFor(
        () => expect(getComputedStyle(find(slot, ".typing-panel")).opacity).toBe("1"),
        SETTLE,
      );
      expect(box(find(slot, "[data-typing-row]"))).toEqual((await arrival).box);
      expect(box(slot)).toEqual(slotBefore);
      expect(measure(canvasElement, surface)).toEqual(before);

      await press(canvasElement, "stop");
      await waitFor(() => expect(slot.querySelector("[data-typing-row]")).toBeNull(), SETTLE);
      expect(box(slot)).toEqual(slotBefore);
      expect(measure(canvasElement, surface)).toEqual(before);
    };

  const replyChipPopsIn =
    (surface: Surface) =>
    async ({ canvasElement }: PlayContext) => {
      const root = await loaded(canvasElement, surface);
      const composer = find(root, "[data-chat-composer]");
      const before = await settled(canvasElement, surface);
      const arrival = firstSight(composer, "[data-composer-reply]");

      await fireEvent.click(find(last(root, surface.message), REPLY_ACTION));
      await waitFor(() => find(composer, "[data-composer-reply]"), SETTLE);

      const firstFrame = await arrival;

      expect(firstFrame).toMatchObject({ running: 0, opacity: "1", transform: "none" });
      expect(firstFrame.box.height).toBe(REPLY_CHIP_PX);
      await waitFor(() => {
        const { gap, row } = measure(canvasElement, surface);

        expect(Math.abs(before.row.top - row.top - REPLY_CHIP_PX)).toBeLessThanOrEqual(1);
        expect(Math.abs(gap - CHAT_TYPING_SLOT_PX)).toBeLessThanOrEqual(1);
      }, SETTLE);
      expect(box(find(composer, "[data-composer-reply]"))).toEqual(firstFrame.box);
    };
</script>

<Story name="Idle, dark" args={{ theme: "dark" }} />

<Story name="Someone typing, dark" args={{ theme: "dark", typers: "one" }} />

<Story name="Reintersect typing, dark" args={{ theme: "dark", typers: "agent" }} />

<Story name="Reintersect typing, light" args={{ theme: "light", typers: "agent" }} />

<Story
  name="Reintersect typing with someone, phone"
  args={{ theme: "dark", typers: "agentAndOne" }}
  globals={PHONE}
/>

<Story name="Replying, dark" args={{ theme: "dark", replying: true }} />

<Story
  name="Replying while someone types, dark"
  args={{ theme: "dark", replying: true, typers: "one" }}
  play={nothingCovered}
/>

<Story
  name="Replying while someone types, light"
  args={{ theme: "light", replying: true, typers: "one" }}
/>

<Story
  name="Replying while someone types, phone"
  args={{ theme: "dark", replying: true, typers: "several" }}
  globals={PHONE}
/>

<Story
  name="Typing moves nothing, circle chat"
  args={{ theme: "dark" }}
  play={typingMovesNothing({ surface: CIRCLE })}
/>

<Story
  name="Typing moves nothing with the reply chip open, circle chat"
  args={{ theme: "dark", replying: true }}
  play={typingMovesNothing({ surface: CIRCLE })}
/>

<Story
  name="Typing moves nothing while scrolled up, circle chat"
  args={{ theme: "dark" }}
  play={typingMovesNothing({ surface: CIRCLE, scrolledUp: true })}
/>

<Story
  name="Reply chip pops in, circle chat"
  args={{ theme: "dark" }}
  play={replyChipPopsIn(CIRCLE)}
/>

<Story asChild name="Typing moves nothing, DM" play={typingMovesNothing({ surface: DM })}>
  <ChatEndSpaceDmPlayground theme="dark" />
</Story>

<Story asChild name="Reply chip pops in, DM" play={replyChipPopsIn(DM)}>
  <ChatEndSpaceDmPlayground theme="dark" />
</Story>

<Story asChild name="Reintersect typing, DM">
  <ChatEndSpaceDmPlayground theme="dark" typing typer="agent" />
</Story>

<Story
  asChild
  name="Reintersect typing moves nothing, DM"
  play={typingMovesNothing({ surface: DM })}
>
  <ChatEndSpaceDmPlayground theme="dark" typer="agent" />
</Story>

<Story asChild name="Typing moves nothing, pane" play={typingMovesNothing({ surface: PANE })}>
  <ChatEndSpacePanePlayground theme="dark" />
</Story>

<Story asChild name="Reply chip pops in, pane" play={replyChipPopsIn(PANE)}>
  <ChatEndSpacePanePlayground theme="dark" />
</Story>

<Story asChild name="Reintersect typing, pane">
  <ChatEndSpacePanePlayground theme="dark" typing typer="agent" />
</Story>

<Story
  asChild
  name="Reintersect typing moves nothing, pane"
  play={typingMovesNothing({ surface: PANE })}
>
  <ChatEndSpacePanePlayground theme="dark" typer="agent" />
</Story>

<Story
  name="Loading under the composer, circle chat, dark"
  args={{ theme: "dark", state: "loading" }}
  play={skeletonRestsOnTheSlot(CIRCLE)}
/>

<Story
  name="Loading under the composer, circle chat, light"
  args={{ theme: "light", state: "loading" }}
  play={skeletonRestsOnTheSlot(CIRCLE)}
/>

<Story
  name="Loading under the composer, circle chat, phone"
  args={{ theme: "dark", state: "loading" }}
  globals={PHONE}
  play={skeletonRestsOnTheSlot(CIRCLE)}
/>

<Story asChild name="Loading under the composer, DM, dark" play={skeletonRestsOnTheSlot(DM)}>
  <ChatEndSpaceDmPlayground theme="dark" state="loading" />
</Story>

<Story asChild name="Loading under the composer, DM, light" play={skeletonRestsOnTheSlot(DM)}>
  <ChatEndSpaceDmPlayground theme="light" state="loading" />
</Story>

<Story
  asChild
  name="Loading under the composer, DM, phone"
  globals={PHONE}
  play={skeletonRestsOnTheSlot(DM)}
>
  <ChatEndSpaceDmPlayground theme="dark" state="loading" />
</Story>

<Story asChild name="Loading above the composer, pane" play={skeletonClearsTheComposer(PANE)}>
  <ChatEndSpacePanePlayground theme="dark" state="eventsLoading" />
</Story>
