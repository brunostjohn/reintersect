/// <reference types="jest" />

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useEnrichedDraft } from "./useEnrichedDraft";

const mockStore = new Map<string, string>();
jest.mock("expo-sqlite/kv-store", () => ({
  getItem: (key: string) => Promise.resolve(mockStore.get(key) ?? null),
  getItemSync: (key: string) => mockStore.get(key) ?? null,
  setItemSync: (key: string, value: string) => mockStore.set(key, value),
  removeItemSync: (key: string) => mockStore.delete(key),
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

it("does not clear a reopened draft with newer unflushed edits after an older send settles", async () => {
  mockStore.clear();
  const first = renderHook(() => useEnrichedDraft({ draftKey: "agent:test:text" }));
  await waitFor(() => expect(first.result.current.hydrated).toBe(true));
  act(() => first.result.current.reportHtml("older message"));
  first.unmount();
  expect(mockStore.get("agent:test:text")).toBe("older message");

  const second = renderHook(() => useEnrichedDraft({ draftKey: "agent:test:text" }));
  await waitFor(() => expect(second.result.current.hydrated).toBe(true));
  act(() => second.result.current.reportHtml("newer message"));
  expect(first.result.current.clearIfUnchanged("older message")).toBe(false);
  second.unmount();
  expect(mockStore.get("agent:test:text")).toBe("newer message");
});
