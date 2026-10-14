import type { CircleViewing } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActivityViewingHarness from "./ActivityViewingHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  startup: { pending: false },
  viewingDms: [] as string[],
  viewingCircles: [] as CircleViewing[],
}));

const registered =
  <T>(list: T[]) =>
  (target: T) => {
    list.push(target);

    return () => {
      list.splice(list.indexOf(target), 1);
    };
  };

vi.mock("$lib/realtimeActivity", () => ({
  useRealtimeActivity: () => ({
    registerViewingDm: registered(mocks.viewingDms),
    registerViewingCircle: registered(mocks.viewingCircles),
  }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({
  useAppStartup: () => mocks.startup,
}));

afterEach(() => {
  document.body.replaceChildren();
  mocks.viewingDms.splice(0);
  mocks.viewingCircles.splice(0);
  mocks.startup.pending = false;
});

const DM = { kind: "dm", partnerId: "member-maya" } as const;
const CHAT = { kind: "circleChat", teamId: "team-launch" } as const;

const mountViewing = (initialTarget: typeof DM | typeof CHAT) => {
  const harness = mount(ActivityViewingHarness, {
    props: { initialTarget },
    target: document.body,
  });
  flushSync();

  return harness;
};

describe("useActivityViewing", () => {
  it("counts a DM shown in Activity's live pane as viewing it, until the pane goes", async () => {
    const harness = mountViewing(DM);

    expect(mocks.viewingDms).toStrictEqual(["member-maya"]);
    expect(mocks.viewingCircles).toStrictEqual([]);

    await unmount(harness);

    expect(mocks.viewingDms).toStrictEqual([]);
  });

  it("counts a circle chat shown in Activity as watching that circle's chat", async () => {
    const harness = mountViewing(CHAT);

    expect(mocks.viewingCircles).toStrictEqual([{ teamId: "team-launch", view: "chat" }]);
    expect(mocks.viewingDms).toStrictEqual([]);

    await unmount(harness);

    expect(mocks.viewingCircles).toStrictEqual([]);
  });

  it("releases the old item when the pane moves to another one", async () => {
    const harness = mountViewing(DM);

    harness.show(CHAT);
    flushSync();

    expect(mocks.viewingDms).toStrictEqual([]);
    expect(mocks.viewingCircles).toStrictEqual([{ teamId: "team-launch", view: "chat" }]);

    harness.show({ kind: "dm", partnerId: "member-theo" });
    flushSync();

    expect(mocks.viewingCircles).toStrictEqual([]);
    expect(mocks.viewingDms).toStrictEqual(["member-theo"]);

    await unmount(harness);
  });

  it("registers nothing until the app has started", async () => {
    mocks.startup.pending = true;
    const harness = mountViewing(DM);

    expect(mocks.viewingDms).toStrictEqual([]);

    await unmount(harness);
  });
});
