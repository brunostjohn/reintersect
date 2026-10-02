import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TaskElapsed from "./TaskElapsed.svelte";

const NOW = Date.parse("2026-09-30T18:00:00.000Z");

const task = (updatedAt: number) => ({ startedAt: NOW - 5500, finishedAt: null, updatedAt });

const elapsedText = (container: HTMLElement) =>
  container.querySelector("[data-task-elapsed]")?.textContent?.trim();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("TaskElapsed", () => {
  it("ticks on the task's second boundary even while its row keeps updating", async () => {
    const { container, rerender } = render(TaskElapsed, {
      props: { task: task(NOW), phase: "running" },
    });

    expect(elapsedText(container)).toBe("5s");

    await vi.advanceTimersByTimeAsync(300);
    await rerender({ task: task(NOW + 300), phase: "running" });
    await vi.advanceTimersByTimeAsync(250);
    await tick();

    expect(elapsedText(container)).toBe("6s");
  });

  it("stays frozen once the turn is no longer live", async () => {
    const { container } = render(TaskElapsed, {
      props: { task: task(NOW - 2500), phase: "stillRunning" },
    });

    await vi.advanceTimersByTimeAsync(5000);
    await tick();

    expect(elapsedText(container)).toBe("3s");
  });
});
