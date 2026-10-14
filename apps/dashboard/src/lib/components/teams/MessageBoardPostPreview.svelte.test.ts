import { cleanup, render } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import MessageBoardPostPreviewPlayground from "./MessageBoardPostPreviewPlayground.svelte";
import { POST_EVENT_ID, PREVIOUS_VISIT_ID } from "./messageBoardPostPreviewFixtures";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/components/teams", () => ({ HereIndicator: () => undefined }));
vi.mock("$lib/hooks", () => ({
  usePostPresence: () => ({ viewerCount: 0 }),
  useRowInteractive: () => ({ ready: false }),
  useStartPostDecision: () => () => undefined,
  usePostNotificationPreference: () => ({ hasExplicitPreference: false }),
}));
vi.mock("$lib/realtimeActivity", () => ({
  setRealtimeActivityContext: () => undefined,
  useRealtimeActivity: () => ({
    getPostViewerMemberIds: () => [],
    registerObservedPost: () => () => undefined,
  }),
}));
vi.mock("$lib/hooks/useRowInteractive.svelte", () => ({
  useRowInteractive: () => ({ ready: false }),
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

test.each([
  { baseline: undefined, newPost: false },
  { baseline: null, newPost: true },
  { baseline: PREVIOUS_VISIT_ID, newPost: true },
  { baseline: POST_EVENT_ID, newPost: false },
])("labels cached activity for baseline $baseline", ({ baseline, newPost }) => {
  const view = render(MessageBoardPostPreviewPlayground, { lastLookActivityId: baseline });
  expect(view.queryByText("New conversation") !== null).toBe(newPost);
});
