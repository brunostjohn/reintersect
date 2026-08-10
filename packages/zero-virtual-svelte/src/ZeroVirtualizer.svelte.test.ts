import { render } from "@testing-library/svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Harness from "./ZeroVirtualizer.test.svelte";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);
vi.stubGlobal("CSS", { escape: (value: string) => value, supports: () => false });

interface Row {
  id: string;
}

const queryState = vi.hoisted(() => ({
  rows: [] as unknown[],
  complete: false,
  calls: [] as unknown[],
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZeroQuery: (queryGetter: () => unknown, optionsGetter: () => unknown) => ({
    get current() {
      return queryGetter() === undefined ? undefined : queryState.rows;
    },
    get details() {
      return { type: queryState.complete ? "complete" : "unknown" };
    },
    get options() {
      return optionsGetter();
    },
  }),
}));

beforeEach(() => {
  queryState.rows = [];
  queryState.complete = false;
  queryState.calls.length = 0;
});

describe("ZeroVirtualizer end to end", () => {
  test("mounts and renders the loaded window", () => {
    queryState.rows = [{ id: "a" }, { id: "b" }, { id: "c" }] satisfies Row[];
    queryState.complete = true;

    const { getByTestId } = render(Harness, {
      onPageQuery: (options: unknown) => queryState.calls.push(options),
    });

    expect(getByTestId("row-a")).toBeTruthy();
    expect(getByTestId("row-c")).toBeTruthy();
  });

  test("maps listDir onto the query direction", () => {
    queryState.complete = true;

    render(Harness, {
      listDir: "forward" as const,
      onPageQuery: (options: unknown) => queryState.calls.push(options),
    });

    const first = queryState.calls[0] as { dir: string } | undefined;
    expect(first?.dir).toBe("forward");
  });

  test("defaults listDir to backward, flipping the core's forward page", () => {
    queryState.complete = true;

    render(Harness, {
      onPageQuery: (options: unknown) => queryState.calls.push(options),
    });

    const first = queryState.calls[0] as { dir: string } | undefined;
    expect(first?.dir).toBe("backward");
  });

  test("exposes the store through bind:virtualizer", () => {
    queryState.rows = [{ id: "a" }] satisfies Row[];
    queryState.complete = true;

    const { component } = render(Harness, {
      onPageQuery: (options: unknown) => queryState.calls.push(options),
    });

    expect(component.handle()?.complete).toBe(true);
    expect(component.handle()?.items).toHaveLength(1);
  });
});
