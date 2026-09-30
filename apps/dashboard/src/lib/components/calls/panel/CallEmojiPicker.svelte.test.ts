import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import CallEmojiPickerHost from "./CallEmojiPicker.test.svelte";

vi.mock("@reintersect/ui/emojiPicker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui/emojiPicker")>()),
  EmojiPicker: (await import("./EmojiPickerStub.test.svelte")).default,
}));
vi.mock("$lib/components/ui/WorkspaceEmojiPicker.svelte", async () => ({
  default: (await import("./EmojiPickerStub.test.svelte")).default,
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const stubPhone = (phone: boolean) => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
};

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("gives a guest on a phone the plain picker in a drawer, without Zero", async () => {
  stubPhone(true);
  const onPick = vi.fn();
  render(CallEmojiPickerHost, { props: { viewer: "guest", open: true, onPick } });
  await settle();

  const drawer = screen.getByRole("dialog");
  const picker = within(drawer).getByTestId("plainEmojiPicker");

  expect(picker.closest("[data-vaul-drawer]")).not.toBeNull();
  expect(picker.dataset.fullWidth).toBe("true");
  expect(screen.queryByTestId("workspaceEmojiPicker")).toBeNull();

  await fireEvent.click(picker);
  await settle();

  expect(onPick).toHaveBeenCalledWith({
    kind: "standard",
    emoji: expect.objectContaining({ id: "tada" }),
  });
  expect(screen.getByTestId("pickerTrigger").getAttribute("aria-expanded")).toBe("false");
});

test("gives a guest on a desktop the plain picker in a popover", async () => {
  stubPhone(false);
  render(CallEmojiPickerHost, { props: { viewer: "guest", open: true, onPick: vi.fn() } });
  await settle();

  const picker = screen.getByTestId("plainEmojiPicker");

  expect(picker.dataset.fullWidth).toBe("false");
  expect(picker.closest("[data-vaul-drawer]")).toBeNull();
  expect(picker.closest("[data-popover-content]")).not.toBeNull();
});

test("gives a member the workspace picker for the circle", async () => {
  stubPhone(true);
  render(CallEmojiPickerHost, {
    props: { viewer: "member", surface: "composer", open: true, onPick: vi.fn() },
  });
  await settle();

  const picker = within(screen.getByRole("dialog")).getByTestId("workspaceEmojiPicker");

  expect(picker.dataset.surface).toBe("composer");
  expect(picker.dataset.teamId).toBe("team-test");
  expect(screen.queryByTestId("plainEmojiPicker")).toBeNull();
});

test("mounts no picker until it opens", async () => {
  stubPhone(true);
  render(CallEmojiPickerHost, { props: { viewer: "guest", onPick: vi.fn() } });
  await settle();

  expect(screen.getByTestId("pickerTrigger")).not.toBeNull();
  expect(screen.queryByTestId("plainEmojiPicker")).toBeNull();

  await fireEvent.click(screen.getByTestId("pickerTrigger"));
  await settle();

  expect(within(screen.getByRole("dialog")).getByTestId("plainEmojiPicker")).not.toBeNull();
});
