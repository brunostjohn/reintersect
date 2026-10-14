import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import StatusMenuHarness from "./StatusMenuHarness.test.svelte";

const NOW = Date.parse("2026-10-12T10:00:00Z");
const HOUR_MILLIS = 3_600_000;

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
      setPresenceOverride: "member.setPresenceOverride",
      clearCustomStatus: "member.clearCustomStatus",
    },
  },
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.mutate.mockClear();
});

test("choosing Do not disturb for 1 hour sets an override that ends in an hour", async () => {
  render(StatusMenuHarness);

  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Availability: Online/ }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Do not disturb/ }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: "1 hour" }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.setPresenceOverride", {
    override: "dnd",
    until: NOW + HOUR_MILLIS,
    duration: "1h",
    source: "preset",
  });
});

test("typing an end for Do not disturb and pressing Enter sets that end as typed", async () => {
  render(StatusMenuHarness);

  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Availability: Online/ }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Do not disturb/ }));

  const input = await screen.findByRole("textbox", { name: "Until when" });

  await fireEvent.input(input, { target: { value: "in 2 hours" } });
  await fireEvent.keyDown(input, { key: "Enter" });

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.setPresenceOverride", {
    override: "dnd",
    until: NOW + 2 * HOUR_MILLIS,
    source: "typed",
  });
});

test("an end past a year shows why and sets nothing", async () => {
  render(StatusMenuHarness);

  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Availability: Online/ }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Idle/ }));

  const input = await screen.findByRole("textbox", { name: "Until when" });

  await fireEvent.input(input, { target: { value: "in 60 weeks" } });
  await fireEvent.keyDown(input, { key: "Enter" });

  expect(await screen.findByText("Pick a time in the next year")).toBeTruthy();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

test("choosing Online clears the override", async () => {
  render(StatusMenuHarness, {
    props: { presenceOverride: { override: "idle", until: NOW + HOUR_MILLIS } },
  });

  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Availability: Idle/ }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: /^Online/ }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.setPresenceOverride", {
    override: null,
    until: null,
  });
});

test("marks the active override and says when it ends", async () => {
  render(StatusMenuHarness, {
    props: { presenceOverride: { override: "dnd", until: NOW + HOUR_MILLIS } },
  });

  await fireEvent.click(
    await screen.findByRole("menuitem", { name: /^Availability: Do not disturb/ }),
  );

  const active = await screen.findByRole("menuitem", { name: /^Do not disturb/ });

  const label = active.textContent?.replace(/\s+/gu, " ").trim();

  expect(label).toMatch(/Until \d{1,2}:\d{2}\s(AM|PM)/);
  expect(label).toContain("Current");
});

test("offers to set a status when none is set", async () => {
  const onEditStatus = vi.fn();

  render(StatusMenuHarness, { props: { onEditStatus } });

  await fireEvent.click(await screen.findByRole("menuitem", { name: "Set a status" }));

  expect(onEditStatus).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Clear status" })).toBeNull();
});

test("clears the custom status without opening the editor", async () => {
  const onEditStatus = vi.fn();

  render(StatusMenuHarness, {
    props: {
      customStatus: { emoji: "🌴", text: "Back Monday", until: NOW + 48 * HOUR_MILLIS },
      onEditStatus,
    },
  });

  expect(await screen.findByText("Back Monday")).toBeTruthy();

  await fireEvent.click(screen.getByRole("button", { name: "Clear status" }));

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("member.clearCustomStatus", {});
  expect(onEditStatus).not.toHaveBeenCalled();
});
