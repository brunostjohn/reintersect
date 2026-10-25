import type { ChatPromise } from "./promises";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PromiseChip from "./PromiseChip.svelte";

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    people: { oneSingularMessage: () => undefined },
    citations: { citedMessage: () => undefined },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ current: undefined }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-theo" }),
}));

const NOW = new Date(2026, 9, 9, 12, 0).getTime();
const HOUR = 3_600_000;

const promise = (overrides: Partial<ChatPromise>): ChatPromise => ({
  id: "promise-1",
  messageId: "dm-1",
  text: "Send the contract",
  dueAt: NOW + 24 * HOUR,
  ownerName: "Kai",
  own: false,
  state: "open",
  machine: null,
  canReopen: false,
  probable: false,
  ...overrides,
});

const markedDone = (overrides: Partial<ChatPromise>) =>
  promise({
    state: "done",
    machine: { kind: "done", at: NOW - HOUR, cited: null },
    canReopen: true,
    ...overrides,
  });

const undoButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>("[data-promise-undo]");

describe("PromiseChip for a promise Reintersect closed", () => {
  afterEach(() => cleanup());

  it("says Reintersect marked it done and keeps the chip in place", () => {
    const { container } = render(PromiseChip, { promise: markedDone({}), now: NOW });
    const chip = container.querySelector<HTMLElement>('[data-chat-promise="promise-1"]');

    expect(chip?.dataset.promiseClosedBy).toBe("reintersect");
    expect(chip?.dataset.promiseState).toBe("done");
    expect(chip?.textContent).toContain("Reintersect marked this done");
  });

  it("says Reintersect removed one it judged was never a promise", () => {
    const { container } = render(PromiseChip, {
      promise: markedDone({
        state: "dropped",
        machine: { kind: "removed", at: NOW - HOUR, cited: null, reason: "joke" },
      }),
      now: NOW,
    });

    expect(container.textContent).toContain("Reintersect removed this");
  });

  it("reopens the promise when Undo is pressed", async () => {
    const onReopen = vi.fn();
    const { container } = render(PromiseChip, { promise: markedDone({}), now: NOW, onReopen });
    const undo = undoButton(container);

    expect(undo?.getAttribute("aria-label")).toBe("Undo and reopen this promise");
    if (undo) await fireEvent.click(undo);

    expect(onReopen).toHaveBeenCalledTimes(1);
  });

  it("offers Undo to the owner as well as to a person it was made to", () => {
    const onReopen = vi.fn();
    const { container } = render(PromiseChip, {
      promise: markedDone({ own: true }),
      now: NOW,
      onReopen,
    });

    expect(undoButton(container)).not.toBeNull();
  });

  it("offers no Undo to someone who can't reopen it", () => {
    const { container } = render(PromiseChip, {
      promise: markedDone({ canReopen: false }),
      now: NOW,
      onReopen: vi.fn(),
    });

    expect(undoButton(container)).toBeNull();
    expect(container.textContent).toContain("Reintersect marked this done");
  });

  it("offers no Undo on a promise a person closed", () => {
    const { container } = render(PromiseChip, {
      promise: promise({ own: true, state: "done", canReopen: true }),
      now: NOW,
      onReopen: vi.fn(),
    });

    expect(undoButton(container)).toBeNull();
    expect(container.textContent).toContain("Done");
  });

  it("keeps Undo and leaves the why card out until the row is live", () => {
    const { container } = render(PromiseChip, {
      promise: markedDone({}),
      now: NOW,
      live: false,
      onReopen: vi.fn(),
    });

    expect(undoButton(container)).not.toBeNull();
    expect(container.querySelector("[data-promise-why-trigger]")).toBeNull();
  });

  it("opens the why from the chip's label once the row is live", () => {
    const { container } = render(PromiseChip, {
      promise: markedDone({}),
      now: NOW,
      onReopen: vi.fn(),
    });

    expect(container.querySelector("button[data-promise-why-trigger]")?.textContent).toContain(
      "Reintersect marked this done",
    );
  });
});

describe("PromiseChip for a promise from a guessed voice", () => {
  afterEach(() => cleanup());

  it("names the owner as probable and marks the chip", () => {
    const { container } = render(PromiseChip, {
      promise: promise({ probable: true }),
      now: NOW,
      live: false,
    });
    const chip = container.querySelector<HTMLElement>('[data-chat-promise="promise-1"]');

    expect(chip?.dataset.promiseProbable).toBe("");
    expect(chip?.textContent).toContain("Probably Kai, due tomorrow");
  });

  it("leaves a promise from a confirmed voice unmarked", () => {
    const { container } = render(PromiseChip, { promise: promise({}), now: NOW, live: false });
    const chip = container.querySelector<HTMLElement>('[data-chat-promise="promise-1"]');

    expect(chip?.dataset.promiseProbable).toBeUndefined();
    expect(chip?.textContent).toContain("Kai, due tomorrow");
  });
});
