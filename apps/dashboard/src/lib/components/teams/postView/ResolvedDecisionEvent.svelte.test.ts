import type { ConversationEvent } from "./types";
import { createUlid } from "@reintersect/database/ulid";
import { flushSync, mount, unmount } from "svelte";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import ResolvedDecisionEvent from "./ResolvedDecisionEvent.svelte";

const mocks = vi.hoisted(() => ({
  phone: { current: false },
  revision: vi.fn(),
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => mocks.phone,
}));
vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ context: {} }),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("./useDecisionRevision.svelte", () => ({
  useDecisionRevision: mocks.revision,
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

const pointerEvent = (type: string, pointerType: string) => {
  const event = new Event(type);

  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    movementX: { value: 3 },
    movementY: { value: 0 },
  });

  return event;
};

test.each([false, true])(
  "decision query demand follows intent and open state (phone: %s)",
  async (phone) => {
    mocks.phone.current = phone;
    mocks.revision.mockReset().mockReturnValue({ state: { kind: "loading" } });
    const target = document.createElement("div");
    document.body.append(target);
    const event = {
      id: createUlid(1000),
      rootPostId: "post",
      decisionId: "decision",
      actorMemberId: null,
    } as ConversationEvent;
    const component = mount(ResolvedDecisionEvent, {
      target,
      props: { event, teamId: "circle" },
    });
    flushSync();

    try {
      const [preview, viewer] = mocks.revision.mock.calls.map(([options]) => options);
      const trigger = target.querySelector<HTMLButtonElement>("button[aria-label='View decision']");
      if (!trigger) throw new Error("Missing decision trigger");

      expect(preview().active).toBe(false);
      expect(viewer().active).toBe(false);

      const pointerType = phone ? "touch" : "mouse";

      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      trigger.dispatchEvent(pointerEvent("pointerenter", pointerType));
      trigger.dispatchEvent(pointerEvent("pointermove", pointerType));
      vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
      flushSync();
      expect(preview().active).toBe(!phone);
      expect(viewer().active).toBe(false);
      trigger.dispatchEvent(new Event("pointerleave"));
      vi.useRealTimers();
      flushSync();
      expect(preview().active).toBe(false);

      trigger.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      flushSync();
      expect(preview().active).toBe(true);
      trigger.click();
      flushSync();
      expect(preview().active).toBe(false);
      expect(viewer()).toEqual({ decisionId: "decision", postId: "post", active: true });
    } finally {
      vi.useRealTimers();
      await unmount(component);
      target.remove();
    }
  },
);

test.each([
  ["postResolved", "resolved this conversation"],
  ["postDecisionUpdated", "updated this decision"],
])("labels a %s decision without relying on loaded timeline rows", async (kind, label) => {
  const id = createUlid(2000);
  mocks.revision.mockReturnValue({ state: { kind: "loading" } });
  const target = document.createElement("div");
  const event = {
    id,
    sortPath: id,
    kind,
    rootPostId: "post",
    decisionId: null,
    actorMemberId: null,
  } as ConversationEvent;
  const component = mount(ResolvedDecisionEvent, { target, props: { event, teamId: "circle" } });
  flushSync();

  try {
    expect(target.textContent).toContain(label);
  } finally {
    await unmount(component);
  }
});

test("hands stamped contributors the avatar rung and leaves unstamped ones on the original", async () => {
  mocks.phone.current = false;
  mocks.revision.mockReset().mockReturnValue({
    state: {
      kind: "ready",
      currentDecisionId: "decision",
      supersededAt: null,
      status: "current",
      decision: {
        id: "decision",
        titleText: "Ship it",
        document: null,
        createdAt: 1,
        post: { title: null, team: { name: "Product", emoji: "#", slug: "product" } },
        sourceRun: null,
        participants: [
          {
            memberId: "stamped",
            member: {
              user: {
                firstName: "Ada",
                lastName: "Lovelace",
                image: "avatars/ada.png",
                imageTransformedAt: 1_756_000_000_000,
              },
            },
          },
          {
            memberId: "legacy",
            member: {
              user: {
                firstName: "Alan",
                lastName: "Turing",
                image: "avatars/alan.png",
                imageTransformedAt: null,
              },
            },
          },
        ],
      },
    },
  });
  const target = document.createElement("div");
  document.body.append(target);
  const event = {
    id: createUlid(3000),
    rootPostId: "post",
    decisionId: "decision",
    actorMemberId: null,
  } as ConversationEvent;
  const component = mount(ResolvedDecisionEvent, { target, props: { event, teamId: "circle" } });
  flushSync();

  try {
    target
      .querySelector<HTMLButtonElement>("button[aria-label='View decision']")
      ?.dispatchEvent(new Event("pointerenter"));
    await vi.waitFor(() => {
      expect(document.body.querySelectorAll("[aria-label='Decision preview'] img")).toHaveLength(2);
    });
    const [ada, alan] = document.body.querySelectorAll("[aria-label='Decision preview'] img");

    expect(ada?.getAttribute("srcset")).toContain("avatars/ada.png__v/w64.webp 64w");
    expect(ada?.getAttribute("sizes")).toBe("16px");
    expect(alan?.getAttribute("src")).toContain("avatars/alan.png");
    expect(alan?.hasAttribute("srcset")).toBe(false);
  } finally {
    await unmount(component);
    target.remove();
  }
});
