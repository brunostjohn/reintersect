import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import ConnectorHistorySelect from "./ConnectorHistorySelect.svelte";

class ResizeObserverStub {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const selectProps = (paid: boolean) =>
  ({
    value: 30,
    paid,
    onchange: () => undefined,
  }) satisfies ComponentProps<typeof ConnectorHistorySelect>;

const openHistory = async () => {
  await fireEvent.pointerDown(screen.getByRole("combobox", { name: "Import history" }), {
    button: 0,
    ctrlKey: false,
    pointerId: 1,
    pointerType: "mouse",
  });

  return screen.findAllByRole("option");
};

beforeAll(() => {
  Object.defineProperty(Element.prototype, "hasPointerCapture", {
    configurable: true,
    value: vi.fn(() => false),
    writable: true,
  });
  Object.defineProperty(Element.prototype, "releasePointerCapture", {
    configurable: true,
    value: vi.fn(),
    writable: true,
  });
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(cleanup);

describe("ConnectorHistorySelect", () => {
  it("locks the longer windows and offers the plans link on a free workspace", async () => {
    render(ConnectorHistorySelect, selectProps(false));
    const options = await openHistory();

    expect(options.map((option) => option.getAttribute("data-value"))).toStrictEqual([
      "30",
      "90",
      "365",
    ]);
    expect(options.map((option) => option.hasAttribute("data-disabled"))).toStrictEqual([
      false,
      true,
      true,
    ]);
    expect(screen.queryByRole("link", { name: "See plans" })).not.toBeNull();
  });

  it("offers every window and no plans link on a paid workspace", async () => {
    render(ConnectorHistorySelect, selectProps(true));
    const options = await openHistory();

    expect(options.map((option) => option.hasAttribute("data-disabled"))).toStrictEqual([
      false,
      false,
      false,
    ]);
    expect(screen.queryByRole("link", { name: "See plans" })).toBeNull();
  });
});
