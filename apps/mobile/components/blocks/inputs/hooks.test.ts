/// <reference types="jest" />

import type { SearchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import { act, renderHook } from "@testing-library/react-native";
import { useOptionSearch } from "./useOptionSearch";
import { useSharedDraft } from "./useSharedDraft";

const completed = (label: string): SearchOutcome => ({
  status: "completed",
  options: [{ value: label, label }],
});

describe("useSharedDraft", () => {
  it("holds an optimistic value until the block revision changes", () => {
    const draft = renderHook(
      ({ revision }: { revision: number }) => useSharedDraft<boolean>(revision),
      {
        initialProps: { revision: 3 },
      },
    );

    act(() => draft.result.current.set(true));
    expect(draft.result.current.current).toBe(true);

    draft.rerender({ revision: 4 });
    expect(draft.result.current.current).toBeUndefined();

    act(() => draft.result.current.set(false));
    expect(draft.result.current.current).toBe(false);
  });

  it("keeps a null choice apart from no draft and drops the draft on clear", () => {
    const draft = renderHook(() => useSharedDraft<string | null>(1));

    expect(draft.result.current.current).toBeUndefined();

    act(() => draft.result.current.set(null));
    expect(draft.result.current.current).toBeNull();

    act(() => draft.result.current.clear());
    expect(draft.result.current.current).toBeUndefined();
  });

  it("holds nothing while there is no block to stamp the draft with", () => {
    const draft = renderHook(() => useSharedDraft<ReadonlyArray<string>>(undefined));

    act(() => draft.result.current.set(["high"]));
    expect(draft.result.current.current).toBeUndefined();
  });
});

describe("useOptionSearch", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("waits for two characters and debounces the search", async () => {
    const search = jest.fn((query: string) => Promise.resolve(completed(query)));
    const options = renderHook(() => useOptionSearch(search));

    act(() => options.result.current.update("w"));
    expect(options.result.current.state).toEqual({ status: "idle" });

    act(() => options.result.current.update("we"));
    act(() => options.result.current.update(" web "));
    expect(options.result.current.state).toMatchObject({ status: "searching", query: "web" });

    await act(() => jest.advanceTimersByTimeAsync(250));

    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("web");
    expect(options.result.current.state).toEqual({
      status: "completed",
      query: "web",
      options: [{ value: "web", label: "web" }],
    });
  });

  it("ignores a slow answer for an older query", async () => {
    const resolvers = new Map<string, (outcome: SearchOutcome) => void>();
    const options = renderHook(() =>
      useOptionSearch(
        (query) => new Promise<SearchOutcome>((resolve) => resolvers.set(query, resolve)),
      ),
    );

    act(() => options.result.current.update("api"));
    await act(() => jest.advanceTimersByTimeAsync(250));
    act(() => options.result.current.update("web"));
    await act(() => jest.advanceTimersByTimeAsync(250));
    await act(async () => resolvers.get("web")?.(completed("web")));
    await act(async () => resolvers.get("api")?.(completed("api")));

    expect(options.result.current.state).toMatchObject({ status: "completed", query: "web" });
  });

  it("reports failures and caps results", async () => {
    const many: SearchOutcome = {
      status: "completed",
      options: Array.from({ length: 80 }, (_, index) => ({ value: `${index}`, label: `${index}` })),
    };
    const failing = renderHook(() =>
      useOptionSearch(() => Promise.resolve<SearchOutcome>({ status: "failed" })),
    );
    const flooding = renderHook(() => useOptionSearch(() => Promise.resolve(many)));

    act(() => failing.result.current.update("api"));
    act(() => flooding.result.current.update("api"));
    await act(() => jest.advanceTimersByTimeAsync(250));

    expect(failing.result.current.state).toMatchObject({ status: "failed", query: "api" });
    expect(flooding.result.current.state).toMatchObject({ status: "completed" });
    expect(
      flooding.result.current.state.status === "completed" &&
        flooding.result.current.state.options.length,
    ).toBe(50);
  });

  it("re-runs the last query on retry", async () => {
    const search = jest.fn(() => Promise.resolve<SearchOutcome>({ status: "failed" }));
    const options = renderHook(() => useOptionSearch(search));

    act(() => options.result.current.update(" api "));
    await act(() => jest.advanceTimersByTimeAsync(250));

    expect(options.result.current.state).toMatchObject({ status: "failed", query: "api" });

    act(() => options.result.current.retry());
    expect(options.result.current.state).toMatchObject({ status: "searching", query: "api" });

    await act(() => jest.advanceTimersByTimeAsync(250));

    expect(search).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenLastCalledWith("api");
  });

  it("drops a pending search once it unmounts", async () => {
    const search = jest.fn((query: string) => Promise.resolve(completed(query)));
    const options = renderHook(() => useOptionSearch(search));

    act(() => options.result.current.update("api"));
    options.unmount();
    await act(() => jest.advanceTimersByTimeAsync(250));

    expect(search).not.toHaveBeenCalled();
  });
});
