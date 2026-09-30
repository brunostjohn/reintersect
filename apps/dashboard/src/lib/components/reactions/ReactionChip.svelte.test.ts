import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import ReactionChipStoryHarness from "./ReactionChipStoryHarness.svelte";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("opens reactor details on a phone long press without toggling the reaction", async () => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches: query.includes("max-width: 767px"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.useFakeTimers();

  render(ReactionChipStoryHarness, {
    groups: [
      {
        emoji: "👍",
        actors: [
          {
            id: "reaction-alex",
            userId: "user-alex",
            memberId: "member-alex",
            firstName: "Alex",
            lastName: "Morgan",
            user: {
              id: "user-alex",
              name: "Alex Morgan",
              firstName: "Alex",
              lastName: "Morgan",
              image: null,
            },
            anchorKeys: [],
            hasWholeReaction: true,
          },
        ],
      },
    ],
  });

  const chip = screen.getByRole("button", { name: /👍 reaction/ });
  await fireEvent.pointerDown(chip, {
    pointerType: "touch",
    button: 0,
    isPrimary: true,
    clientX: 10,
    clientY: 10,
  });
  await fireEvent.pointerMove(chip, { pointerType: "touch", clientX: 30, clientY: 10 });
  await vi.advanceTimersByTimeAsync(400);
  await fireEvent.pointerUp(chip, { pointerType: "touch" });
  expect(screen.queryByRole("dialog", { name: ":+1: reactions" })).toBeNull();

  await fireEvent.pointerDown(chip, { pointerType: "touch", button: 0, isPrimary: true });
  await vi.advanceTimersByTimeAsync(400);
  await fireEvent.pointerUp(chip, { pointerType: "touch" });
  await fireEvent.click(chip);

  expect(screen.getByRole("dialog", { name: ":+1: reactions" }).textContent).toContain(
    "Alex Morgan",
  );
  expect(screen.getByRole("heading", { name: ":+1: reactions" }).textContent).toBe(":+1:");
  expect(chip.getAttribute("aria-pressed")).toBe("false");

  await fireEvent.contextMenu(chip);
  await fireEvent.pointerDown(chip, { pointerType: "touch", button: 0, isPrimary: true });
  await fireEvent.pointerUp(chip, { pointerType: "touch" });
  await fireEvent.click(chip);

  expect(chip.getAttribute("aria-pressed")).toBe("true");
});

it("opens from touch events when an ancestor captures pointerdown", async () => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches: query.includes("max-width: 767px"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.useFakeTimers();

  const { container } = render(ReactionChipStoryHarness, {
    groups: [{ emoji: "👍", actors: [] }],
  });
  container.addEventListener("pointerdown", (event) => event.stopImmediatePropagation(), true);

  const chip = screen.getByRole("button", { name: /👍 reaction/ });
  await fireEvent.pointerDown(chip, { pointerType: "touch", isPrimary: true });
  await fireEvent.touchStart(chip, { touches: [{ clientX: 10, clientY: 10 }] });
  await vi.advanceTimersByTimeAsync(400);
  await fireEvent.touchEnd(chip);
  await fireEvent.click(chip);

  expect(screen.getByRole("dialog", { name: ":+1: reactions" })).toBeTruthy();
  expect(chip.getAttribute("aria-pressed")).toBe("false");
});

it("shows a custom emoji shortcode once in the phone drawer", async () => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches: query.includes("max-width: 767px"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  render(ReactionChipStoryHarness, {
    groups: [{ emoji: "custom:emoji-1", actors: [] }],
  });

  await fireEvent.contextMenu(screen.getByRole("button", { name: /:shipit: reaction/ }));

  const dialog = screen.getByRole("dialog", { name: ":shipit: reactions" });
  expect(dialog.textContent?.match(/:shipit:/g)).toHaveLength(1);
  expect(screen.getByRole("heading", { name: ":shipit: reactions" }).textContent).toBe(":shipit:");
});

it("opens the held reaction and switches the people list from the reaction rail", async () => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches: query.includes("max-width: 767px"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  render(ReactionChipStoryHarness, {
    groups: [
      {
        emoji: "👍",
        actors: [
          {
            id: "alex",
            firstName: "Alex",
            lastName: "Morgan",
            anchorKeys: [],
            hasWholeReaction: true,
          },
        ],
      },
      {
        emoji: "custom:emoji-1",
        actors: [
          {
            id: "priya",
            firstName: "Priya",
            lastName: "Shah",
            anchorKeys: [],
            hasWholeReaction: true,
          },
        ],
      },
    ],
  });

  await fireEvent.contextMenu(screen.getByRole("button", { name: /:shipit: reaction/ }));
  const dialog = screen.getByRole("dialog", { name: ":shipit: reactions" });
  expect(dialog.textContent).toContain("Priya Shah");
  expect(dialog.textContent).not.toContain("Alex Morgan");

  await fireEvent.click(within(dialog).getByRole("button", { name: /:\+1: reaction/ }));
  expect(screen.getByRole("dialog", { name: ":+1: reactions" }).textContent).toContain(
    "Alex Morgan",
  );
  expect(dialog.textContent).not.toContain("Priya Shah");
});
