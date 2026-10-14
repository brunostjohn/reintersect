import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import NewPostTopbarButton from "./NewPostTopbarButton.svelte";

const mocks = vi.hoisted(() => ({ openFrom: vi.fn() }));
const live = $state({ conversationsCircleId: null as string | null });

vi.mock("$lib/components/composer/composerState.svelte", () => ({
  composerState: { openFrom: mocks.openFrom },
}));
vi.mock("$lib/components/composer/useComposerCircles.svelte", () => ({
  useActiveConversationsCircle: () => ({
    get circleId() {
      return live.conversationsCircleId;
    },
  }),
}));

beforeEach(() => {
  live.conversationsCircleId = null;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("stays out of the top bar away from a conversations-only circle", () => {
  const view = render(NewPostTopbarButton);

  expect(view.queryByRole("button", { name: "New conversation" })).toBeNull();
});

test("opens the composer on the conversations-only circle in view", async () => {
  live.conversationsCircleId = "circle-launch";

  const view = render(NewPostTopbarButton);

  await fireEvent.click(view.getByRole("button", { name: "New conversation" }));

  expect(mocks.openFrom).toHaveBeenCalledExactlyOnceWith({
    circleId: "circle-launch",
    entrypoint: "circle_topbar",
  });

  live.conversationsCircleId = null;
  flushSync();

  expect(view.queryByRole("button", { name: "New conversation" })).toBeNull();
});
