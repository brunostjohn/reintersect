import type { ContextPromise } from "./types";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memberAuthor } from "$lib/components/circleChat/rowLabels";
import PromisesSection from "./PromisesSection.svelte";

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const NOW = new Date(2026, 9, 9, 12, 0).getTime();
const HOUR = 3_600_000;

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_mutator: string, _args: unknown) => Promise.resolve()),
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    promise: { markDone: "promise.markDone", drop: "promise.drop", reopen: "promise.reopen" },
  },
  queries: {
    people: { oneSingularMessage: () => undefined },
    citations: { citedMessage: () => undefined },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => { readonly mutator: string }) => ({
    mutate: (args: unknown) => mocks.mutate(options().mutator, args),
  }),
  useZeroQuery: () => ({ current: undefined }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-theo" }),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$lib/components/identity", () => ({ ActorAvatar: () => undefined }));

const promise = (overrides: Partial<ContextPromise>): ContextPromise => ({
  id: "promise-1",
  text: "Send the contract",
  owner: memberAuthor(
    { id: PARTNER, user: { firstName: "Kai", lastName: "Brennan" } },
    { memberId: PARTNER, viewerId: VIEWER },
  ),
  mine: false,
  dueAt: NOW + 24 * HOUR,
  href: null,
  state: "open",
  machine: null,
  citedHref: null,
  canReopen: true,
  probable: false,
  ...overrides,
});

const markedDone = (overrides: Partial<ContextPromise>) =>
  promise({
    state: "done",
    machine: { kind: "done", at: NOW - HOUR, cited: null },
    ...overrides,
  });

const renderSection = (promises: ReadonlyArray<ContextPromise>) =>
  render(PromisesSection, { promises, partnerName: "Kai", nowMs: NOW });

const undoButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>("[data-promise-undo]");

describe("PromisesSection with promises Reintersect closed", () => {
  beforeEach(() => mocks.mutate.mockClear());

  afterEach(() => cleanup());

  it("says Reintersect marked it done in the due line's place", () => {
    const { container } = renderSection([markedDone({})]);
    const row = container.querySelector<HTMLElement>("[data-dm-context-promise]");

    expect(row?.dataset.promiseState).toBe("done");
    expect(row?.querySelector('[data-dm-context-promise-line="done"]')?.textContent).toContain(
      "Reintersect marked this done",
    );
    expect(row?.querySelector("[data-dm-context-promise-due]")).toBeNull();
  });

  it("reopens the promise through promise.reopen when Undo is pressed", async () => {
    const { container } = renderSection([markedDone({})]);
    const undo = undoButton(container);

    if (undo) await fireEvent.click(undo);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith("promise.reopen", { id: "promise-1" });
  });

  it("offers Undo on your own promise too, in place of Mark done and Drop", () => {
    const { container } = renderSection([markedDone({ mine: true })]);

    expect(undoButton(container)).not.toBeNull();
    expect(container.querySelectorAll("[data-dm-context-promise] button")).toHaveLength(2);
  });

  it("offers no Undo to someone who can't reopen it", () => {
    const { container } = renderSection([markedDone({ canReopen: false })]);

    expect(undoButton(container)).toBeNull();
    expect(container.textContent).toContain("Reintersect marked this done");
  });

  it("offers no Undo on an open promise", () => {
    const { container } = renderSection([promise({})]);

    expect(undoButton(container)).toBeNull();
  });

  it("counts only open promises in the heading", () => {
    const { container } = renderSection([
      promise({ id: "promise-2" }),
      markedDone({}),
      markedDone({
        id: "promise-3",
        state: "dropped",
        machine: { kind: "removed", at: NOW - HOUR, cited: null, reason: null },
      }),
    ]);

    expect(container.querySelector("h3 + span")?.textContent).toBe("1");
    expect(container.querySelectorAll("[data-dm-context-promise]")).toHaveLength(3);
  });

  it("leaves the count out when every listed promise is closed", () => {
    const { container } = renderSection([markedDone({})]);

    expect(container.querySelector("h3 + span")).toBeNull();
  });

  it("keeps the new date on a promise Reintersect moved", () => {
    const { container } = renderSection([
      promise({
        dueAt: NOW + 72 * HOUR,
        machine: { kind: "moved", at: NOW - HOUR, cited: null, fromDueAt: NOW + 24 * HOUR },
      }),
    ]);

    expect(
      container.querySelector('[data-dm-context-promise-line="moved"]')?.textContent,
    ).toContain("Due Monday");
    expect(undoButton(container)).toBeNull();
  });
});

describe("PromisesSection with promises from a guessed voice", () => {
  afterEach(() => cleanup());

  const probableLabels = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("[data-dm-context-promise-probable]"), (node) =>
      node.textContent?.trim(),
    );

  it("names who probably made each one beside its due date", () => {
    const { container } = renderSection([
      promise({ id: "theirs", probable: true }),
      promise({ id: "mine", mine: true, probable: true, dueAt: null }),
      promise({ id: "sure" }),
    ]);

    expect(probableLabels(container)).toEqual(["Probably Kai", "Probably you"]);
    expect(container.querySelector("[data-dm-context-promise-due]")?.textContent).toContain(
      "Probably Kai",
    );
  });

  it("keeps the probable owner on a promise Reintersect closed", () => {
    const { container } = renderSection([markedDone({ probable: true })]);

    expect(container.querySelector('[data-dm-context-promise-line="done"]')?.textContent).toContain(
      "Probably Kai",
    );
  });
});
