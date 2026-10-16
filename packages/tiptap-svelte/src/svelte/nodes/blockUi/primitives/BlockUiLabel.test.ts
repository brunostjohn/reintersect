// @vitest-environment jsdom

import { type ComponentProps, flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BlockUiChip from "./BlockUiChip.svelte";
import BlockUiLabel from "./BlockUiLabel.svelte";
import LabelInButton from "./LabelInButton.test.svelte";
import LabelInRow from "./LabelInRow.test.svelte";
import { LONG_PRESS_MS } from "./longPress.ts";

const layout = { overflowing: false };

const observed = { targets: 0 };

const LINE_BOX_PX = 20;

class ImmediateResizeObserver implements ResizeObserver {
  readonly #callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
  }

  observe() {
    observed.targets += 1;
    this.#callback([], this);
  }

  unobserve() {
    observed.targets -= 1;
  }

  disconnect() {}
}

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ImmediateResizeObserver);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => LINE_BOX_PX);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(() =>
    layout.overflowing ? LINE_BOX_PX * 3 : LINE_BOX_PX,
  );
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  layout.overflowing = false;
  observed.targets = 0;
});

const mountWith = (create: (target: HTMLElement) => ReturnType<typeof mount>) => {
  const target = document.createElement("div");

  document.body.append(target);
  mounted.push(create(target));
  flushSync();

  return target;
};

const mountLabel = (props: ComponentProps<typeof BlockUiLabel>) =>
  mountWith((target) => mount(BlockUiLabel, { target, props }));

const labelIn = (target: HTMLElement) => target.querySelector<HTMLElement>("[data-block-label]");

const pointer = (type: string) => {
  const event = new MouseEvent(type, { bubbles: true, clientX: 4, clientY: 4 });

  Object.defineProperty(event, "pointerType", { value: "touch" });

  return event;
};

describe("BlockUiLabel", () => {
  it("clamps to its role's lines and stays out of the tab order while everything fits", () => {
    const label = labelIn(mountLabel({ labelRole: "title", text: "Access review" }));

    expect(label?.style.getPropertyValue("--block-ui-lines")).toBe("2");
    expect(label?.hasAttribute("tabindex")).toBe(false);
    expect(label?.hasAttribute("data-clamped")).toBe(false);
  });

  it("becomes a focusable tooltip trigger only once it is actually clamped", () => {
    layout.overflowing = true;

    const label = labelIn(mountLabel({ labelRole: "chip", text: "A chip label that runs long" }));

    expect(label?.getAttribute("tabindex")).toBe("0");
    expect(label?.hasAttribute("data-clamped")).toBe(true);
    expect(label?.getAttribute("data-state")).toBe("closed");
  });

  it("opens the tooltip on a long press", () => {
    vi.useFakeTimers();
    layout.overflowing = true;

    const label = labelIn(
      mountLabel({ labelRole: "title", text: "A title that needs a third line" }),
    );

    label?.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    flushSync();

    expect(label?.getAttribute("data-state")).not.toBe("closed");
  });

  it("offers Show more for clamped long text and toggles it in place", () => {
    layout.overflowing = true;

    const target = mountLabel({ labelRole: "description", text: "A description that runs on." });
    const button = target.querySelector<HTMLButtonElement>("[data-block-show-more]");
    const label = labelIn(target);

    expect(button?.textContent?.trim()).toBe("Show more");
    expect(button?.getAttribute("aria-expanded")).toBe("false");
    expect(button?.getAttribute("aria-controls")).toBe(label?.id);
    expect(label?.hasAttribute("tabindex")).toBe(false);

    button?.click();
    flushSync();

    expect(button?.textContent?.trim()).toBe("Show less");
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    expect(label?.classList.contains("block")).toBe(true);
  });

  it("hides Show more when the text fits", () => {
    expect(
      mountLabel({ labelRole: "description", text: "Short." }).querySelector(
        "[data-block-show-more]",
      ),
    ).toBeNull();
  });

  it("clamps body text to its maxLines", () => {
    const label = labelIn(mountLabel({ labelRole: "body", maxLines: 3, text: "Body" }));

    expect(label?.style.getPropertyValue("--block-ui-lines")).toBe("3");
  });

  it("never makes a clamped label inside a control focusable", () => {
    layout.overflowing = true;

    const control = mountWith((target) =>
      mount(LabelInButton, { target, props: { text: "Approve the production deploy for web" } }),
    ).querySelector("[data-control]");

    expect(control?.querySelector("[tabindex]")).toBeNull();
    expect(control?.querySelector("[data-state]")).toBeNull();
    expect(control?.querySelector("[data-block-label]")?.hasAttribute("data-clamped")).toBe(false);
  });

  it("moves a clamped chip's reveal onto the chip itself", () => {
    layout.overflowing = true;

    const host = mountWith((target) =>
      mount(BlockUiChip, {
        target,
        props: {
          tone: "warning",
          label: "Quarterly revenue reconciliation",
          glyph: { kind: "none" },
          dataType: "uiBadge",
        },
      }),
    );
    const chip = host.querySelector<HTMLElement>('[data-type="uiBadge"]');

    expect(chip?.getAttribute("tabindex")).toBe("0");
    expect(chip?.hasAttribute("data-clamped")).toBe(true);
    expect(chip?.querySelector("[tabindex]")).toBeNull();
  });
});

describe("BlockUiLabel in a static row", () => {
  const mountInRow = (label: ComponentProps<typeof BlockUiLabel>) =>
    mountWith((target) => mount(LabelInRow, { target, props: { label } }));

  const goLive = (target: HTMLElement) => {
    target.querySelector<HTMLButtonElement>("[data-go-live]")?.click();
    flushSync();
  };

  it("paints a clamped title without a tooltip or an observer until the row goes live", () => {
    layout.overflowing = true;

    const target = mountInRow({ labelRole: "title", text: "A title that needs a third line" });

    expect(labelIn(target)?.hasAttribute("tabindex")).toBe(false);
    expect(observed.targets).toBe(0);

    goLive(target);

    expect(labelIn(target)?.getAttribute("tabindex")).toBe("0");
    expect(observed.targets).toBe(1);
  });

  it("decides Show more at mount, before the row goes live", () => {
    layout.overflowing = true;

    const target = mountInRow({ labelRole: "description", text: "A description that runs on." });

    expect(target.querySelector("[data-block-show-more]")?.textContent?.trim()).toBe("Show more");
    expect(observed.targets).toBe(0);
  });

  it("never measures a label inside a control", () => {
    layout.overflowing = true;

    mountWith((target) =>
      mount(LabelInButton, { target, props: { text: "Approve the production deploy for web" } }),
    );

    expect(observed.targets).toBe(0);
  });
});
