import type { ActivityEntry, ActivityMode } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActivityDetailHarness from "./ActivityDetailHarness.test.svelte";
import { SETTLE_MS } from "./activityMotion";

const mocks = vi.hoisted(() => ({ viewingDms: [] as string[] }));

vi.mock("$lib/realtimeActivity", () => ({
  useRealtimeActivity: () => ({
    registerViewingDm: (partnerId: string) => {
      mocks.viewingDms.push(partnerId);

      return () => {
        mocks.viewingDms.splice(mocks.viewingDms.indexOf(partnerId), 1);
      };
    },
  }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => undefined }));

vi.mock("./activitySubject.svelte", () => ({
  useNamedActivityEntry: (source: () => ActivityEntry) => ({
    get current() {
      return source();
    },
  }),
}));

vi.mock("./ActivityThing.svelte", async () => ({
  default: (await import("./ActivityThingProbe.test.svelte")).default,
}));

vi.mock("./ActivityPreview.svelte", () => ({ default: () => undefined }));

vi.mock("./ActivityBack.svelte", () => ({ default: () => undefined }));

vi.mock("./ActivityHeaderActions.svelte", () => ({ default: () => undefined }));

vi.mock("./ActivityReasonLine.svelte", () => ({ default: () => undefined }));

vi.mock("./activityPromise.svelte", () => ({ useActivityPromise: () => ({ current: null }) }));

const dmEntry = (partnerId: string): ActivityEntry => ({
  id: `item-${partnerId}`,
  subjectKind: "dm",
  subjectId: partnerId,
  reason: "direct",
  actor: null,
  agentKind: null,
  circle: null,
  postId: null,
  refiledPostId: null,
  phase: null,
  title: null,
  titleByMachine: false,
  verb: "reply",
  target: null,
  unread: true,
  needsYou: false,
  requestVerbs: [],
  streamKey: null,
  summary: null,
  unavailable: false,
  deleted: false,
  snoozed: false,
  lastEventAt: 1000,
});

afterEach(() => {
  document.body.replaceChildren();
  mocks.viewingDms.splice(0);
});

const mountDetail = (mode: ActivityMode) => {
  const detail = mount(ActivityDetailHarness, {
    props: { initialEntry: dmEntry("member-maya"), mode },
    target: document.body,
  });
  flushSync();

  return detail;
};

describe("ActivityDetail viewing", () => {
  it("doesn't count a row that is only being previewed as viewing it", async () => {
    const detail = mountDetail("preview");

    expect(mocks.viewingDms).toStrictEqual([]);

    await unmount(detail);
  });

  it("counts the live pane as viewing, and lets go when it closes", async () => {
    const detail = mountDetail("live");

    expect(mocks.viewingDms).toStrictEqual(["member-maya"]);

    await unmount(detail);

    expect(mocks.viewingDms).toStrictEqual([]);
  });

  it("releases the previous row when another one goes live", async () => {
    const detail = mountDetail("live");

    detail.select(dmEntry("member-theo"));
    flushSync();

    expect(mocks.viewingDms).toStrictEqual(["member-theo"]);

    await unmount(detail);
  });
});

describe("ActivityDetail preview layer", () => {
  const previewLayer = () => document.body.querySelector("[data-activity-preview-layer]");

  it("keeps the preview while a row is only being previewed", async () => {
    vi.useFakeTimers();
    const detail = mountDetail("preview");

    vi.advanceTimersByTime(SETTLE_MS);
    flushSync();

    expect(previewLayer()).not.toBeNull();

    await unmount(detail);
    vi.useRealTimers();
  });

  it("removes the preview once the live pane has settled over it", async () => {
    vi.useFakeTimers();
    const detail = mountDetail("live");

    expect(previewLayer()).not.toBeNull();

    vi.advanceTimersByTime(SETTLE_MS);
    flushSync();

    expect(previewLayer()).toBeNull();

    await unmount(detail);
    vi.useRealTimers();
  });
});
