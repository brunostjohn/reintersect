import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import TapRevealHarness from "./TapRevealHarness.test.svelte";

const press = (target: Element, pointerType: string) => {
  target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType }));
};

const tap = async (target: Element) => {
  press(target, "touch");
  await fireEvent.touchStart(target);
  await fireEvent.touchEnd(target);
  await fireEvent.click(target);
  flushSync();
};

const click = async (target: Element) => {
  press(target, "mouse");
  await fireEvent.click(target);
  flushSync();
};

const pinned = () => screen.getByTestId("row").hasAttribute("data-pinned");

afterEach(cleanup);

describe("useTapReveal", () => {
  it("pins the row when a finger taps the message, even if a menu area swallows the press", async () => {
    render(TapRevealHarness);
    flushSync();

    await tap(screen.getByTestId("body"));

    expect(pinned()).toBe(true);
  });

  it("leaves mouse clicks to hover", async () => {
    render(TapRevealHarness);
    flushSync();

    await click(screen.getByTestId("body"));

    expect(pinned()).toBe(false);
  });

  it("leaves a mouse click after a tap to hover", async () => {
    render(TapRevealHarness);
    flushSync();

    await tap(screen.getByTestId("body"));
    press(screen.getByTestId("outside"), "touch");
    await click(screen.getByTestId("body"));

    expect(pinned()).toBe(false);
  });

  it("lets a control inside the message keep its own tap", async () => {
    render(TapRevealHarness);
    flushSync();

    await tap(screen.getByRole("button", { name: "Open image" }));

    expect(pinned()).toBe(false);
  });

  it("stays pinned when the same message is tapped again", async () => {
    render(TapRevealHarness);
    flushSync();

    await tap(screen.getByTestId("body"));
    await tap(screen.getByTestId("body"));

    expect(pinned()).toBe(true);
  });

  it("unpins when the tap lands outside the row", async () => {
    render(TapRevealHarness);
    flushSync();

    await tap(screen.getByTestId("body"));
    press(screen.getByTestId("outside"), "touch");
    flushSync();

    expect(pinned()).toBe(false);
  });

  it("unpins once an action is chosen", async () => {
    render(TapRevealHarness);
    flushSync();

    await tap(screen.getByTestId("body"));
    await tap(screen.getByRole("button", { name: "Reply" }));

    expect(pinned()).toBe(false);
  });

  it("does not pin a row that is not interactive", async () => {
    render(TapRevealHarness, { enabled: false });
    flushSync();

    await tap(screen.getByTestId("body"));

    expect(pinned()).toBe(false);
  });
});
