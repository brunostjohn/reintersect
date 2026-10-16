import type { SearchOutcome } from "#svelte/nodes/blockUi/context/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OptionSearch } from "./optionSearch.svelte";

const completed = (label: string): SearchOutcome => ({
  status: "completed",
  options: [{ value: label, label }],
});

describe("OptionSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for two characters and debounces the search", async () => {
    const search = vi.fn((query: string) => Promise.resolve(completed(query)));
    const options = new OptionSearch(search);

    options.update("w");
    expect(options.state).toEqual({ status: "idle" });

    options.update("we");
    options.update("web");
    expect(options.state).toMatchObject({ status: "searching", query: "web" });

    await vi.advanceTimersByTimeAsync(250);

    expect(search).toHaveBeenCalledOnce();
    expect(search).toHaveBeenCalledWith("web");
    expect(options.state).toEqual({
      status: "completed",
      query: "web",
      options: [{ value: "web", label: "web" }],
    });
  });

  it("ignores a slow answer for an older query", async () => {
    const resolvers = new Map<string, (outcome: SearchOutcome) => void>();
    const options = new OptionSearch(
      (query) => new Promise<SearchOutcome>((resolve) => resolvers.set(query, resolve)),
    );

    options.update("api");
    await vi.advanceTimersByTimeAsync(250);
    options.update("web");
    await vi.advanceTimersByTimeAsync(250);
    resolvers.get("web")?.(completed("web"));
    await vi.advanceTimersByTimeAsync(0);
    resolvers.get("api")?.(completed("api"));
    await vi.advanceTimersByTimeAsync(0);

    expect(options.state).toMatchObject({ status: "completed", query: "web" });
  });

  it("reports failures and caps results", async () => {
    const many: SearchOutcome = {
      status: "completed",
      options: Array.from({ length: 80 }, (_, index) => ({
        value: `${index}`,
        label: `${index}`,
      })),
    };
    const failing = new OptionSearch(() => Promise.resolve({ status: "failed" }));
    const flooding = new OptionSearch(() => Promise.resolve(many));

    failing.update("api");
    flooding.update("api");
    await vi.advanceTimersByTimeAsync(250);

    expect(failing.state).toMatchObject({ status: "failed", query: "api" });
    expect(flooding.state.status === "completed" && flooding.state.options.length).toBe(50);
  });

  it("retries a failed query right away", async () => {
    const search = vi
      .fn<(query: string) => Promise<SearchOutcome>>()
      .mockResolvedValueOnce({ status: "failed" })
      .mockResolvedValueOnce(completed("api"));
    const options = new OptionSearch(search);

    options.retry();
    expect(options.state).toEqual({ status: "idle" });

    options.update("api");
    await vi.advanceTimersByTimeAsync(250);
    expect(options.state).toMatchObject({ status: "failed", query: "api" });

    options.retry();
    expect(options.state).toMatchObject({ status: "searching", query: "api" });
    await vi.advanceTimersByTimeAsync(0);

    expect(search).toHaveBeenNthCalledWith(2, "api");
    expect(options.state).toMatchObject({ status: "completed", query: "api" });
  });
});
