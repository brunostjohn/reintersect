/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { useEnrichedDraft } from "./useEnrichedDraft";

const mockStore = new Map<string, string>();
jest.mock("expo-sqlite/kv-store", () => ({
  getItemSync: (key: string) => mockStore.get(key) ?? null,
  setItemSync: (key: string, value: string) => mockStore.set(key, value),
  removeItemSync: (key: string) => mockStore.delete(key),
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

it("restores a stored draft on the first render", () => {
  mockStore.clear();
  mockStore.set("composer:title", "Half-written title");

  const { result } = renderHook(() => useEnrichedDraft({ draftKey: "composer:title" }));

  expect(result.current.restoredHtml).toBe("Half-written title");
});

it("rereads the stored draft when the key changes", () => {
  mockStore.clear();
  mockStore.set("composer:a", "first");
  mockStore.set("composer:b", "second");

  const { result, rerender } = renderHook(
    ({ draftKey }: { draftKey: string }) => useEnrichedDraft({ draftKey }),
    { initialProps: { draftKey: "composer:a" } },
  );
  rerender({ draftKey: "composer:b" });

  expect(result.current.restoredHtml).toBe("second");
});

it("does not clear a reopened draft with newer unflushed edits after an older send settles", () => {
  mockStore.clear();
  const first = renderHook(() => useEnrichedDraft({ draftKey: "agent:test:text" }));
  act(() => first.result.current.reportHtml("older message"));
  first.unmount();
  expect(mockStore.get("agent:test:text")).toBe("older message");

  const second = renderHook(() => useEnrichedDraft({ draftKey: "agent:test:text" }));
  expect(second.result.current.restoredHtml).toBe("older message");
  act(() => second.result.current.reportHtml("newer message"));
  expect(first.result.current.clearIfUnchanged("older message")).toBe(false);
  second.unmount();
  expect(mockStore.get("agent:test:text")).toBe("newer message");
});
