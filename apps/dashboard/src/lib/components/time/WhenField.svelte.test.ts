import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import WhenFieldHarness from "./WhenFieldHarness.test.svelte";

const NOW = new Date(2026, 8, 27, 14, 17, 0, 0).getTime();

const HOUR = 3_600_000;

const setup = async () => {
  const onPick = vi.fn();
  const onPreset = vi.fn();
  const view = render(WhenFieldHarness, { props: { now: () => NOW, onPick, onPreset } });
  const input = await screen.findByRole("textbox", { name: "Snooze until" });

  input.focus();

  const menuOpen = () =>
    view.container.querySelector("[data-menu-open]")?.getAttribute("data-menu-open");

  return { input, menuOpen, onPick, onPreset };
};

afterEach(() => {
  cleanup();
});

test("typing letters and spaces stays in the field instead of driving the menu", async () => {
  const { input, menuOpen, onPreset } = await setup();
  const reachedDocument = vi.fn();

  document.addEventListener("keydown", reachedDocument);

  for (const key of ["t", "o", " ", "m", "Home", "ArrowLeft", "ArrowUp"]) {
    await fireEvent.keyDown(input, { key });
  }

  document.removeEventListener("keydown", reachedDocument);

  expect(document.activeElement).toBe(input);
  expect(onPreset).not.toHaveBeenCalled();
  expect(menuOpen()).toBe("true");
  expect(reachedDocument).not.toHaveBeenCalled();
});

test("Escape still reaches the menu so it can close", async () => {
  const { input } = await setup();
  const reachedDocument = vi.fn();

  document.addEventListener("keydown", reachedDocument);
  await fireEvent.keyDown(input, { key: "Escape" });
  document.removeEventListener("keydown", reachedDocument);

  expect(reachedDocument).toHaveBeenCalledOnce();
});

test("shows a live preview and Enter picks it, closing the menu", async () => {
  const { input, menuOpen, onPick } = await setup();

  await fireEvent.input(input, { target: { value: "in 2 hours" } });

  expect(screen.queryByRole("menuitem", { name: /^Today, 4:17\sPM$/iu })).not.toBeNull();

  await fireEvent.keyDown(input, { key: "Enter" });

  expect(onPick).toHaveBeenCalledExactlyOnceWith(NOW + 2 * HOUR);
  expect(menuOpen()).toBe("false");
});

test("Enter does nothing while the text can't be read, and says so", async () => {
  const { input, menuOpen, onPick } = await setup();

  await fireEvent.input(input, { target: { value: "whenever" } });
  await fireEvent.keyDown(input, { key: "Enter" });

  expect(screen.queryByText("Couldn't read that time")).not.toBeNull();
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(onPick).not.toHaveBeenCalled();
  expect(menuOpen()).toBe("true");
});

test("says when a time is in the past or too far ahead", async () => {
  const { input } = await setup();

  await fireEvent.input(input, { target: { value: "in 0" } });

  expect(screen.queryByText("That's in the past")).not.toBeNull();

  await fireEvent.input(input, { target: { value: "in 6 weeks" } });

  expect(screen.queryByText("Pick a time in the next 30 days")).not.toBeNull();
});

test("ArrowDown moves into the presets and ArrowUp comes back to the field", async () => {
  const { input } = await setup();

  await fireEvent.keyDown(input, { key: "ArrowDown" });

  const first = screen.getByRole("menuitem", { name: "Later today" });

  expect(document.activeElement).toBe(first);

  await fireEvent.keyDown(first, { key: "ArrowUp" });

  expect(document.activeElement).toBe(input);
});

test("typing on a preset sends the keys back to the field", async () => {
  const { input } = await setup();

  await fireEvent.keyDown(input, { key: "ArrowDown" });
  await fireEvent.keyDown(screen.getByRole("menuitem", { name: "Later today" }), { key: "t" });

  expect(document.activeElement).toBe(input);
});

test("moving the pointer over and off a preset keeps focus in the field", async () => {
  const { input, onPreset } = await setup();
  const preset = screen.getByRole("menuitem", { name: "Tomorrow morning" });

  await fireEvent.pointerMove(preset, { pointerType: "mouse" });
  await fireEvent.pointerLeave(preset, { pointerType: "mouse" });

  expect(document.activeElement).toBe(input);
  expect(onPreset).not.toHaveBeenCalled();
});

test("a preset still picks on click", async () => {
  const { menuOpen, onPreset } = await setup();

  await fireEvent.click(screen.getByRole("menuitem", { name: "Tomorrow morning" }));

  expect(onPreset).toHaveBeenCalledExactlyOnceWith("tomorrow");
  expect(menuOpen()).toBe("false");
});
