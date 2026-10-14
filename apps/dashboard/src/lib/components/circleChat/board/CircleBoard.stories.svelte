<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import BoardPlayground from "./BoardPlayground.svelte";
  import { BUSY_LANE_CARDS, STORY_LONG_STATUS } from "./boardStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Board",
    component: BoardPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  interface DragOptions {
    readonly postId: string;
    readonly lane: string;
  }

  interface Point {
    readonly x: number;
    readonly y: number;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const DRAG_STEPS = [0.2, 0.4, 0.6, 0.8, 1];

  const DESCRIBED_CARD = '[data-post-id="post-status-page"]';

  const element = (root: HTMLElement, selector: string) => {
    const found = root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`Story element ${selector} was not rendered`);

    return found;
  };

  const centre = (target: Element): Point => {
    const rect = target.getBoundingClientRect();

    return { x: rect.left + rect.width / 2, y: rect.top + Math.min(rect.height / 2, 160) };
  };

  const between = (from: Point, to: Point, progress: number): Point => ({
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
  });

  const pointer = (type: string, at: Point, buttons: number) =>
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      isPrimary: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons,
      clientX: at.x,
      clientY: at.y,
    });

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  const pickUp = async (canvasElement: HTMLElement, { postId, lane }: DragOptions) => {
    const card = await waitFor(() => element(canvasElement, `[data-post-id="post-${postId}"]`));
    const target = element(canvasElement, `[data-board-lane="${lane}"]`);

    target.scrollIntoView({ block: "nearest", inline: "nearest" });
    await nextFrame();

    const from = centre(card);
    const to = centre(target);

    element(card, "a[href]").dispatchEvent(pointer("pointerdown", from, 1));

    for (const progress of DRAG_STEPS) {
      window.dispatchEvent(pointer("pointermove", between(from, to, progress), 1));
      await nextFrame();
    }

    return to;
  };

  const holdOver =
    (options: DragOptions) =>
    async ({ canvasElement }: PlayContext) => {
      await pickUp(canvasElement, options);
    };

  const holdOverAgreed = async (context: PlayContext) => {
    await holdOver({ postId: "status-page", lane: "agreed" })(context);
    await waitFor(async () => {
      await expect(
        element(
          context.canvasElement,
          '[data-board-lane="agreed"] [data-board-slot="post-status-page"]',
        ),
      ).toBeVisible();
    });
  };

  const holdOverDecided = async (context: PlayContext) => {
    await holdOver({ postId: "pricing", lane: "decided" })(context);
    await waitFor(async () => {
      await expect(
        element(context.canvasElement, '[data-board-lane="decided"] [role="status"]'),
      ).toBeVisible();
      await expect(
        element(
          context.canvasElement,
          '[data-board-lane="agreed"] [data-board-slot="post-pricing"]',
        ),
      ).toBeVisible();
    });
  };

  const dropOnAgreed = async ({ canvasElement }: PlayContext) => {
    const at = await pickUp(canvasElement, { postId: "status-page", lane: "agreed" });

    window.dispatchEvent(pointer("pointerup", at, 0));
    await waitFor(async () => {
      await expect(
        element(canvasElement, '[data-board-lane="agreed"] [data-post-id="post-status-page"]'),
      ).toBeVisible();
      await expect(canvasElement.querySelector("[data-board-ghost]")).toBeNull();
    });
  };

  const cancelWithEscape = async ({ canvasElement }: PlayContext) => {
    await pickUp(canvasElement, { postId: "status-page", lane: "doing" });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(async () => {
      await expect(
        element(canvasElement, '[data-board-lane="discussing"] [data-post-id="post-status-page"]'),
      ).toBeVisible();
      await expect(canvasElement.querySelector("[data-board-ghost]")).toBeNull();
    });
  };

  const moveFromMenu =
    ({ postId, lane }: DragOptions) =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(() => element(canvasElement, `[data-post-id="post-${postId}"]`));

      const card = element(canvasElement, `[data-post-id="post-${postId}"]`);

      await userEvent.click(within(card).getByRole("button", { name: "Conversation actions" }));
      await userEvent.click(await within(document.body).findByRole("menuitem", { name: lane }));
    };

  const moveToAgreed = moveFromMenu({ postId: "status-page", lane: "Agreed" });

  const readOnlyMenu = async ({ canvasElement }: PlayContext) => {
    const card = await waitFor(() => element(canvasElement, '[data-post-id="post-status-page"]'));

    await userEvent.click(within(card).getByRole("button", { name: "Conversation actions" }));
    await within(document.body).findByRole("menuitem", { name: "Open conversation" });
    await expect(within(document.body).queryByRole("menuitem", { name: "Agreed" })).toBeNull();
  };

  const longStatusInMenu = async ({ canvasElement }: PlayContext) => {
    const card = await waitFor(() => element(canvasElement, '[data-post-id="post-status-page"]'));

    await userEvent.click(within(card).getByRole("button", { name: "Conversation actions" }));
    await within(document.body).findByRole("menuitem", { name: STORY_LONG_STATUS.label });
  };

  const longStatusOnPhone = async ({ canvasElement }: PlayContext) => {
    const waiting = new RegExp(`^${m.circle_chat_status_phase({ phase: "waiting" })}`);
    const picker = await waitFor(() => element(canvasElement, "[data-board-phase-picker]"));

    await userEvent.click(within(picker).getByRole("button", { name: waiting }));
    await within(canvasElement).findByText(STORY_LONG_STATUS.label);
  };

  const OLDEST_DISCUSSING = `post-busy-discussing-${BUSY_LANE_CARDS}`;

  const scrollLaneToEnd = async (canvasElement: HTMLElement, lane: string) => {
    const list = await waitFor(() =>
      element(canvasElement, `[data-board-lane="${lane}"] [data-board-lane-list]`),
    );

    list.scrollTop = list.scrollHeight;
    await nextFrame();

    return list;
  };

  const busyLaneScrolledToEnd = async ({ canvasElement }: PlayContext) => {
    const lane = await waitFor(() => element(canvasElement, '[data-board-lane="discussing"]'));

    await waitFor(async () => {
      const rendered = lane.querySelectorAll("[data-board-card]").length;

      await expect(rendered).toBeGreaterThan(0);
      await expect(rendered).toBeLessThan(BUSY_LANE_CARDS);
    });

    const list = await scrollLaneToEnd(canvasElement, "discussing");

    await expect(getComputedStyle(list).overflowX).toBe("hidden");
    await waitFor(async () => {
      await expect(element(lane, `[data-post-id="${OLDEST_DISCUSSING}"]`)).toBeVisible();
    });
  };

  const dropBelowTheFold = async ({ canvasElement }: PlayContext) => {
    await scrollLaneToEnd(canvasElement, "discussing");
    await waitFor(() => element(canvasElement, `[data-post-id="${OLDEST_DISCUSSING}"]`));

    const at = await pickUp(canvasElement, {
      postId: OLDEST_DISCUSSING.replace("post-", ""),
      lane: "agreed",
    });

    window.dispatchEvent(pointer("pointerup", at, 0));
    await waitFor(async () => {
      await expect(
        element(canvasElement, `[data-board-lane="agreed"] [data-post-id="${OLDEST_DISCUSSING}"]`),
      ).toBeVisible();
      await expect(canvasElement.querySelector("[data-board-ghost]")).toBeNull();
    });
  };

  const movedToAgreed = async (context: PlayContext) => {
    await moveToAgreed(context);
    await waitFor(async () => {
      const moved = element(
        context.canvasElement,
        '[data-board-lane="agreed"] [data-post-id="post-status-page"]',
      );

      await expect(moved).toBeVisible();
      await expect(moved.contains(document.activeElement)).toBe(true);
    });
  };

  const describedCard = (canvasElement: HTMLElement) =>
    waitFor(() => element(canvasElement, DESCRIBED_CARD));

  const createsTheDescription = async ({ canvasElement }: PlayContext) => {
    const card = await describedCard(canvasElement);

    await expect(card.querySelector("[data-smart-line-pending]")?.textContent?.trim()).toBe(
      m.circle_chat_smart_line_pending(),
    );
  };

  const leavesTheLineOut = async ({ canvasElement }: PlayContext) => {
    const card = await describedCard(canvasElement);

    await expect(card.querySelector("[data-smart-line-pending]")).toBeNull();
  };
</script>

<Story name="Launch week, dark" args={{ theme: "dark" }} />

<Story name="Launch week, light" args={{ theme: "light" }} />

<Story
  name="Many columns with per-circle statuses, dark"
  args={{ theme: "dark", statuses: true }}
/>

<Story
  name="Many columns with per-circle statuses, light"
  args={{ theme: "light", statuses: true }}
/>

<Story name="Long status name, dark" args={{ theme: "dark", statuses: true, longStatus: true }} />

<Story name="Long status name, light" args={{ theme: "light", statuses: true, longStatus: true }} />

<Story
  name="Long status name, card menu open"
  args={{ theme: "dark", statuses: true, longStatus: true }}
  play={longStatusInMenu}
/>

<Story
  name="Phone, long status name"
  args={{ theme: "dark", statuses: true, longStatus: true }}
  globals={PHONE}
  play={longStatusOnPhone}
/>

<Story name="Dragging a card" args={{ theme: "dark" }} play={holdOverAgreed} />

<Story name="Dragging a card, light" args={{ theme: "light" }} play={holdOverAgreed} />

<Story name="Dropped into another lane" args={{ theme: "dark" }} play={dropOnAgreed} />

<Story
  name="Dragging onto Decided without a Decision"
  args={{ theme: "dark" }}
  play={holdOverDecided}
/>

<Story name="Drag cancelled with Escape" args={{ theme: "dark" }} play={cancelWithEscape} />

<Story name="Moved from the card menu" args={{ theme: "dark" }} play={movedToAgreed} />

<Story name="Move fails, toast" args={{ theme: "dark", moveFails: true }} play={moveToAgreed} />

<Story
  name="Read-only circle, no moves"
  args={{ theme: "dark", readOnly: true }}
  play={readOnlyMenu}
/>

<Story name="Busy lanes, dark" args={{ theme: "dark", busy: true }} />

<Story name="Busy lanes, light" args={{ theme: "light", busy: true }} />

<Story
  name="Busy lane scrolled to the end"
  args={{ theme: "dark", busy: true }}
  play={busyLaneScrolledToEnd}
/>

<Story
  name="Dropped below the fold of a busy lane"
  args={{ theme: "dark", busy: true }}
  play={dropBelowTheFold}
/>

<Story name="Empty circle" args={{ theme: "dark", fixture: "empty" }} />

<Story name="Loading" args={{ theme: "dark", fixture: "loading" }} />

<Story name="Error" args={{ theme: "dark", fixture: "error" }} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, light" args={{ theme: "light" }} globals={PHONE} />

<Story name="Phone with statuses" args={{ theme: "dark", statuses: true }} globals={PHONE} />

<Story name="Phone, busy" args={{ theme: "dark", busy: true }} globals={PHONE} />

<Story name="Phone, loading" args={{ theme: "dark", fixture: "loading" }} globals={PHONE} />

<Story
  name="Creating description, dark"
  args={{ theme: "dark", describing: "pending" }}
  play={createsTheDescription}
/>

<Story
  name="Creating description, light"
  args={{ theme: "light", describing: "pending" }}
  play={createsTheDescription}
/>

<Story
  name="Phone, creating description, dark"
  args={{ theme: "dark", describing: "pending" }}
  globals={PHONE}
  play={createsTheDescription}
/>

<Story
  name="No description after the window, dark"
  args={{ theme: "dark", describing: "expired" }}
  play={leavesTheLineOut}
/>
