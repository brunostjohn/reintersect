import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import MessageBoardEmptyState from "./MessageBoardEmptyState.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  startup: undefined as { pending: boolean } | undefined,
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => mocks.startup }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.startup = undefined;
});

test("records the visible empty state after startup reveals", () => {
  const startup = $state({ pending: true });
  mocks.startup = startup;
  render(MessageBoardEmptyState);
  expect(mocks.capture).not.toHaveBeenCalled();
  startup.pending = false;
  flushSync();
  expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("empty_state_shown", {
    kind: "message_board",
  });
});

test("records the empty state immediately outside the startup gate", () => {
  render(MessageBoardEmptyState);
  expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("empty_state_shown", {
    kind: "message_board",
  });
});
