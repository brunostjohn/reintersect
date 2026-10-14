<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array, Option, Order } from "effect";
  import { expect, userEvent, waitFor } from "storybook/test";
  import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
  import ChatFocusDepthPlayground from "./ChatFocusDepthPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Focus depth",
    component: ChatFocusDepthPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const HERO_COPY = postIdOf("hero-copy");

  const WATCH_MS = 1400;

  const depthOf = (row: Element) => Number(row.getAttribute("data-chat-depth"));

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const focusThenClear = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const chip = await waitFor(
      () => {
        const found = canvasElement.querySelector<HTMLElement>(`[data-switch-tag="${HERO_COPY}"]`);
        if (found === null) throw new Error("No hero copy chip yet");

        return found;
      },
      { timeout: 15_000 },
    );

    await pause(WATCH_MS / 2);
    await userEvent.click(chip);

    await waitFor(() => {
      const dimmed = [...canvasElement.querySelectorAll('[data-chat-emphasis="focusDimmed"]')];
      const depths = dimmed.map(depthOf);

      expect(dimmed.length).toBeGreaterThan(0);
      expect(depths.every((depth) => depth >= 1 && depth <= 5)).toBe(true);
      expect(depths).toContain(1);
      expect(Math.max(...depths)).toBeGreaterThan(1);
    });

    await pause(WATCH_MS);
    await userEvent.keyboard("{Escape}");

    await waitFor(() => {
      expect(canvasElement.querySelector("[data-chat-depth]")).toBeNull();
      expect(canvasElement.querySelector("[data-chat-return]")).not.toBeNull();
    });
    await waitFor(() => expect(canvasElement.querySelector("[data-chat-return]")).toBeNull());
  };

  const APP_ROW_WRAPPER_RULE =
    "[data-virtual-sizer] > [data-vrow-key] { background-color: hsl(var(--background)); }";

  const FOCUS_SETTLE_MS = 600;

  const OVERLAP_EPSILON_PX = 0.5;

  const wrappersOf = (canvasElement: HTMLElement) => [
    ...canvasElement.querySelectorAll<HTMLElement>("[data-virtual-sizer] > [data-vrow-key]"),
  ];

  const layoutOf = (canvasElement: HTMLElement) =>
    new Map(
      Array.map(wrappersOf(canvasElement), (wrapper) => [
        wrapper.dataset.vrowKey ?? "",
        `${wrapper.offsetTop}:${wrapper.offsetHeight}`,
      ]),
    );

  const isSeeThrough = (element: Element) => {
    const color = getComputedStyle(element).backgroundColor;

    return color === "transparent" || /^rgba\(.+,\s*0\)$/.test(color);
  };

  const overlaps = (first: DOMRect, second: DOMRect) =>
    first.top < second.bottom - OVERLAP_EPSILON_PX &&
    second.top < first.bottom - OVERLAP_EPSILON_PX;

  const dimmedRowIn = (wrapper: Element) =>
    wrapper.querySelector<HTMLElement>('[data-chat-emphasis="focusDimmed"]');

  const deepestChip = (canvasElement: HTMLElement) => {
    const rows = [...canvasElement.querySelectorAll<HTMLElement>("[data-chat-row]")];
    const firstRowOf = (chip: HTMLElement) =>
      rows.findIndex((row) => row.dataset.chatConversation === chip.dataset.switchTag);
    const chips = [...canvasElement.querySelectorAll<HTMLElement>("[data-switch-tag]")];

    if (!Array.isNonEmptyArray(chips)) throw new Error("No topic chips yet");

    return Array.max(chips, Order.mapInput(Order.number, firstRowOf));
  };

  const dimmedRowsKeepTheirContent = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const appRowWrappers = document.createElement("style");
    appRowWrappers.textContent = APP_ROW_WRAPPER_RULE;
    document.head.append(appRowWrappers);

    try {
      const chip = await waitFor(() => deepestChip(canvasElement), { timeout: 15_000 });
      const before = layoutOf(canvasElement);

      await userEvent.click(chip);
      await waitFor(() => expect(canvasElement.querySelector("[data-chat-depth]")).not.toBeNull());
      await pause(FOCUS_SETTLE_MS);

      const wrappers = wrappersOf(canvasElement);
      const after = layoutOf(canvasElement);
      const overflowing = Array.filter(wrappers, (wrapper) => {
        const row = dimmedRowIn(wrapper);

        return (
          row !== null &&
          row.getBoundingClientRect().bottom >
            wrapper.getBoundingClientRect().bottom + OVERLAP_EPSILON_PX
        );
      });
      const covering = Array.flatMap(wrappers, (wrapper, index) => {
        const row = dimmedRowIn(wrapper);
        if (row === null) return [];

        const seen = row.getBoundingClientRect();

        return Array.filterMap(wrappers.slice(index + 1), (later) =>
          overlaps(seen, later.getBoundingClientRect()) && !isSeeThrough(later)
            ? Option.some(`${wrapper.dataset.vrowKey} under ${later.dataset.vrowKey}`)
            : Option.none(),
        );
      });

      expect(overflowing.length).toBeGreaterThan(0);
      expect(covering).toEqual([]);
      expect(
        Array.filter([...before], ([key, box]) => after.has(key) && after.get(key) !== box),
      ).toEqual([]);

      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(canvasElement.querySelector("[data-chat-return]")).toBeNull());
    } finally {
      appRowWrappers.remove();
    }
  };
</script>

<Story name="Depth falloff" args={{ theme: "dark" }} />

<Story name="Depth falloff, phone" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Depth falloff, focus then clear" args={{ theme: "dark" }} play={focusThenClear} />

<Story
  name="Depth falloff, dimmed rows keep their whole content"
  args={{ theme: "dark" }}
  play={dimmedRowsKeepTheirContent}
/>
