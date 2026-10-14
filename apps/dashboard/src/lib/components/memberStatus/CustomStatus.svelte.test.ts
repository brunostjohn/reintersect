import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import CustomStatusHarness from "./CustomStatusHarness.test.svelte";

const NOW = Date.parse("2026-10-12T10:00:00Z");
const MINUTE_MILLIS = 60_000;

const source = (overrides: Record<string, unknown> = {}) => ({
  customStatusEmoji: "🌴",
  customStatusText: "Back Monday",
  customStatusUntil: NOW + 60 * MINUTE_MILLIS,
  inCallSince: null,
  ...overrides,
});

const statusElement = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-custom-status]");

const tooltip = () => document.body.querySelector<HTMLElement>("[data-tooltip-content]");

const tooltipText = () => tooltip()?.textContent?.replace(/\s+/gu, " ").trim();

const hover = async (element: HTMLElement) => {
  await fireEvent.pointerEnter(element, { pointerType: "mouse" });
  await fireEvent.pointerMove(element, { pointerType: "mouse" });
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("waits 750ms before showing the status tooltip, even under a zero-delay provider", async () => {
  const view = render(CustomStatusHarness, { props: { source: source() } });
  const status = statusElement(view.container);

  if (!status) throw new Error("Expected the status emoji");

  await hover(status);
  await vi.advanceTimersByTimeAsync(700);

  expect(tooltip()).toBeNull();

  await vi.advanceTimersByTimeAsync(60);

  expect(tooltipText()).toMatch(/^Back Monday · until \d/);
});

test("says only when it clears when the status has no text", async () => {
  const view = render(CustomStatusHarness, {
    props: { source: source({ customStatusText: null }) },
  });
  const status = statusElement(view.container);

  if (!status) throw new Error("Expected the status emoji");

  await hover(status);
  await vi.advanceTimersByTimeAsync(800);

  expect(tooltipText()).toMatch(/^Until \d/);
});

test("keeps the status out of the tab order", () => {
  const view = render(CustomStatusHarness, { props: { source: source() } });

  expect(statusElement(view.container)?.getAttribute("tabindex")).toBe("-1");
});

test("disappears when it expires without a reload", async () => {
  const view = render(CustomStatusHarness, {
    props: { source: source({ customStatusUntil: NOW + MINUTE_MILLIS }) },
  });

  expect(statusElement(view.container)).not.toBeNull();

  await vi.advanceTimersByTimeAsync(MINUTE_MILLIS - 1000);

  expect(statusElement(view.container)).not.toBeNull();

  await vi.advanceTimersByTimeAsync(1001);

  expect(statusElement(view.container)).toBeNull();
});

test("never shows a status that had already expired", () => {
  const view = render(CustomStatusHarness, {
    props: { source: source({ customStatusUntil: NOW - MINUTE_MILLIS }) },
  });

  expect(statusElement(view.container)).toBeNull();
});

test("keeps a status with no clear time", async () => {
  const view = render(CustomStatusHarness, {
    props: { source: source({ customStatusUntil: null }) },
  });

  await vi.advanceTimersByTimeAsync(7 * 24 * 60 * MINUTE_MILLIS);

  expect(statusElement(view.container)).not.toBeNull();
});
