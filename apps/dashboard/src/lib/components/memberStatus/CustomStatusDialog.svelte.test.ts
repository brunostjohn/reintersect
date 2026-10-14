import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, assert, beforeEach, expect, test, vi } from "vitest";
import CustomStatusDialogHarness from "./CustomStatusDialogHarness.test.svelte";

const NOW = Date.parse("2026-10-12T10:00:00Z");
const MINUTE_MILLIS = 60_000;

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_mutator: string, _args: unknown) => Promise.resolve()),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (config: () => { mutator: string }) => ({
    isPending: false,
    isPendingFor: () => false,
    mutate: (args: unknown) => mocks.mutate(config().mutator, args),
  }),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    member: {
      setCustomStatus: "member.setCustomStatus",
      clearCustomStatus: "member.clearCustomStatus",
    },
  },
}));

const dialogOpen = (container: HTMLElement) =>
  container.querySelector("[data-dialog-open]")?.getAttribute("data-dialog-open");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.mutate.mockClear();
});

test("counts characters against the limit as you type", async () => {
  render(CustomStatusDialogHarness);

  const input = await screen.findByRole("textbox", { name: "Status" });

  expect(screen.queryByText("0/100")).not.toBeNull();

  await fireEvent.input(input, { target: { value: "Out for lunch" } });

  expect(screen.queryByText("13/100")).not.toBeNull();
  expect(input.getAttribute("maxlength")).toBe("100");
});

test("keeps Save disabled until there is an emoji or text", async () => {
  render(CustomStatusDialogHarness);

  const save = await screen.findByRole("button", { name: "Save" });

  expect(save.hasAttribute("disabled")).toBe(true);
});

test("saves a suggestion with its own clear time", async () => {
  const view = render(CustomStatusDialogHarness);

  await fireEvent.click(await screen.findByRole("button", { name: /Commuting/ }));
  await fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.setCustomStatus", {
    emoji: "🚌",
    text: "Commuting",
    until: NOW + 30 * MINUTE_MILLIS,
    duration: "30m",
    source: "preset",
  });
  expect(dialogOpen(view.container)).toBe("false");
});

test("saves a typed clear time from the Clear after menu", async () => {
  render(CustomStatusDialogHarness);

  await fireEvent.input(await screen.findByRole("textbox", { name: "Status" }), {
    target: { value: "Focus" },
  });
  await fireEvent.click(screen.getByLabelText("Clear after"));

  const when = await screen.findByRole("textbox", { name: "Until when" });

  await fireEvent.input(when, { target: { value: "in 3 hours" } });
  await fireEvent.keyDown(when, { key: "Enter" });

  expect(screen.getByLabelText("Clear after").textContent?.replace(/\s+/gu, " ").trim()).toMatch(
    /^Until /u,
  );

  await fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.setCustomStatus", {
    emoji: "💬",
    text: "Focus",
    until: NOW + 180 * MINUTE_MILLIS,
    source: "typed",
  });
});

test("gives typed text the default emoji and trims it", async () => {
  render(CustomStatusDialogHarness);

  await fireEvent.input(await screen.findByRole("textbox", { name: "Status" }), {
    target: { value: "  Focus time  " },
  });
  await fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(mocks.mutate).toHaveBeenCalledWith(
    "member.setCustomStatus",
    expect.objectContaining({ emoji: "💬", text: "Focus time" }),
  );
});

test("keeps the existing clear time when editing a status", async () => {
  const until = NOW + 90 * MINUTE_MILLIS;

  render(CustomStatusDialogHarness, {
    props: { status: { emoji: "🌴", text: "Back Monday", until } },
  });

  const input = await screen.findByRole("textbox", { name: "Status" });

  assert(input instanceof HTMLInputElement);
  expect(input.value).toBe("Back Monday");
  expect(screen.queryByText("Suggestions")).toBeNull();

  await fireEvent.input(input, { target: { value: "Back Tuesday" } });
  await fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.setCustomStatus", {
    emoji: "🌴",
    text: "Back Tuesday",
    until,
  });
});

test("clears an existing status and closes", async () => {
  const view = render(CustomStatusDialogHarness, {
    props: { status: { emoji: "🌴", text: "Back Monday", until: null } },
  });

  await fireEvent.click(await screen.findByRole("button", { name: "Clear status" }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.clearCustomStatus", {});
  expect(dialogOpen(view.container)).toBe("false");
});

test("offers no Clear for a status that isn't set yet", async () => {
  render(CustomStatusDialogHarness);

  await screen.findByRole("textbox", { name: "Status" });

  expect(screen.queryByRole("button", { name: "Clear status" })).toBeNull();
});
