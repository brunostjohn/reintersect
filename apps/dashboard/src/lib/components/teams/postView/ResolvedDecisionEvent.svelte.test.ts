import type { ConversationEvent } from "./types";
import { createUlid } from "@reintersect/database/ulid";
import { flushSync, mount, unmount } from "svelte";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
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

      trigger.dispatchEvent(new Event("pointerenter"));
      flushSync();
      expect(preview().active).toBe(!phone);
      expect(viewer().active).toBe(false);
      trigger.dispatchEvent(new Event("pointerleave"));
      flushSync();
      expect(preview().active).toBe(false);

      trigger.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      flushSync();
      expect(preview().active).toBe(!phone);
      trigger.click();
      flushSync();
      expect(preview().active).toBe(false);
      expect(viewer()).toEqual({ decisionId: "decision", postId: "post", active: true });
    } finally {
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
