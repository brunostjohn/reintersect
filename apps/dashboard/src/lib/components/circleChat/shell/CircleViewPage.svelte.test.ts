import type { CircleViewing } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CircleViewPageHarness from "./CircleViewPageHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  startup: { pending: false },
  viewing: [] as CircleViewing[],
}));

vi.mock("@reintersect/zero", () => ({ queries: { circleChat: { card: () => undefined } } }));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ stale: false, current: undefined }),
}));

vi.mock("$lib/hooks", () => ({
  useCircle: () => ({
    circle: { id: "team-launch", emoji: "🚀", name: "Launch" },
    thisCircleQuery: { stale: false, error: undefined, notFound: false },
  }),
  useTitle: () => undefined,
}));

vi.mock("$lib/realtimeActivity", () => ({
  useRealtimeActivity: () => ({
    registerViewingCircle: (target: CircleViewing) => {
      mocks.viewing.push(target);

      return () => {
        mocks.viewing.splice(mocks.viewing.indexOf(target), 1);
      };
    },
  }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({
  useAppStartup: () => mocks.startup,
  useAppStartupReady: () => undefined,
}));

afterEach(() => {
  document.body.replaceChildren();
  mocks.viewing.splice(0);
  mocks.startup.pending = false;
});

const mountPage = (initialView: "chat" | "board") => {
  const page = mount(CircleViewPageHarness, { props: { initialView }, target: document.body });
  flushSync();

  return page;
};

describe("CircleViewPage viewing presence", () => {
  it("registers the circle's chat while the chat view is open", async () => {
    const page = mountPage("chat");

    expect(mocks.viewing).toStrictEqual([{ teamId: "team-launch", view: "chat" }]);

    await unmount(page);

    expect(mocks.viewing).toStrictEqual([]);
  });

  it("moves the registration when the member switches to another view", async () => {
    const page = mountPage("chat");

    page.show("board");
    flushSync();

    expect(mocks.viewing).toStrictEqual([{ teamId: "team-launch", view: "board" }]);

    await unmount(page);
  });

  it("registers nothing until the app has started", async () => {
    mocks.startup.pending = true;
    const page = mountPage("chat");

    expect(mocks.viewing).toStrictEqual([]);

    await unmount(page);
  });
});
