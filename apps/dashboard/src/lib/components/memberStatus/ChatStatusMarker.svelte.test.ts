import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, assert, beforeEach, expect, test, vi } from "vitest";
import ChatStatusMarkerHarness from "./ChatStatusMarkerHarness.test.svelte";

const NOW = Date.parse("2026-10-12T10:00:00Z");

const marker = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-chat-status-marker]");

const tooltip = () => document.body.querySelector<HTMLElement>("[data-tooltip-content]");

const normalized = (value: string | null | undefined) => value?.replace(/\s+/gu, " ").trim();

const renderMarker = (memberId: string, live = true) =>
  render(ChatStatusMarkerHarness, { props: { memberId, live, now: NOW } });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("shows only the custom status emoji after the name", () => {
  const view = renderMarker("member-ada");
  const found = marker(view.container);

  expect(normalized(found?.querySelector("[data-chat-status-emoji]")?.textContent)).toContain("🌴");
  expect(found?.querySelector("[data-chat-status-dnd]")).toBeNull();
  expect(found?.querySelectorAll(":scope > :not(.sr-only)")).toHaveLength(1);
});

test("shows a moon for Do not disturb", () => {
  const view = renderMarker("member-kai");
  const found = marker(view.container);

  expect(found?.querySelector("[data-chat-status-dnd]")).not.toBeNull();
  expect(found?.querySelector("[data-chat-status-emoji]")).toBeNull();
});

test("shows the emoji before the moon when both apply", () => {
  const view = renderMarker("member-mira");
  const marks = Array.from(
    marker(view.container)?.querySelectorAll("[data-chat-status-emoji], [data-chat-status-dnd]") ??
      [],
    (mark) => (mark.hasAttribute("data-chat-status-emoji") ? "emoji" : "moon"),
  );

  expect(marks).toEqual(["emoji", "moon"]);
});

test("shows the meeting emoji while someone is in a call", () => {
  const view = renderMarker("member-theo");

  expect(
    normalized(marker(view.container)?.querySelector("[data-chat-status-emoji]")?.textContent),
  ).toContain("📅");
});

test("renders nothing for someone without a status who isn't on Do not disturb", () => {
  const view = renderMarker("member-nobody");

  expect(marker(view.container)).toBeNull();
});

test("puts the status in the accessible text and keeps it out of the tab order", () => {
  const view = renderMarker("member-mira");
  const line = view.container.querySelector("[data-name-line]");

  expect(normalized(line?.textContent)).toMatch(/Status: Launch review/);
  expect(normalized(line?.textContent)).toMatch(/Do not disturb/);
  expect(view.container.querySelector("[tabindex='0']")).toBeNull();
});

test("a static row never mounts the tooltip", async () => {
  const view = renderMarker("member-kai", false);
  const found = marker(view.container);

  if (!found) throw new Error("Expected the marker");

  await fireEvent.pointerEnter(found, { pointerType: "mouse" });
  await fireEvent.pointerMove(found, { pointerType: "mouse" });
  await vi.advanceTimersByTimeAsync(1000);

  expect(marker(view.container)?.hasAttribute("data-state")).toBe(false);
  expect(tooltip()).toBeNull();
});

test("a live row shows the status tooltip after 750ms", async () => {
  const view = renderMarker("member-kai");
  const staticMarker = marker(view.container);

  if (!staticMarker) throw new Error("Expected the marker");

  await fireEvent.pointerEnter(staticMarker, { pointerType: "mouse" });
  await tick();

  const trigger = marker(view.container);

  if (!trigger) throw new Error("Expected the tooltip trigger");

  expect(trigger.getAttribute("tabindex")).toBe("-1");

  await fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
  await fireEvent.pointerMove(trigger, { pointerType: "mouse" });
  await vi.advanceTimersByTimeAsync(700);

  expect(tooltip()).toBeNull();

  await vi.advanceTimersByTimeAsync(60);

  expect(normalized(tooltip()?.textContent)).toMatch(/Do not disturb · until \d/);
});

test("the tooltip lists the custom status and Do not disturb together", async () => {
  const view = renderMarker("member-mira");
  const staticMarker = marker(view.container);

  if (!staticMarker) throw new Error("Expected the marker");

  await fireEvent.pointerEnter(staticMarker, { pointerType: "mouse" });
  await tick();

  const trigger = marker(view.container);

  if (!trigger) throw new Error("Expected the tooltip trigger");

  await fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
  await fireEvent.pointerMove(trigger, { pointerType: "mouse" });
  await vi.advanceTimersByTimeAsync(800);

  const content = tooltip();

  assert(content instanceof HTMLElement);
  expect(normalized(content.textContent)).toContain("Launch review");
  expect(normalized(content.textContent)).toContain("Do not disturb");
  expect(normalized(content.textContent)).not.toContain("until");
});
