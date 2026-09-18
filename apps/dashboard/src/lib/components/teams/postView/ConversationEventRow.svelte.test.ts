import type { ConversationEvent } from "./types";
import { createUlid } from "@reintersect/database/ulid";
import { flushSync, mount, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import ConversationEventRow from "./ConversationEventRow.svelte";

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));
vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  useZero: () => ({ context: {} }),
}));
vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  useRowSync: () => undefined,
  useZero: () => ({ context: {} }),
}));
vi.mock("$lib/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/hooks")>()),
  useRowInteractive: () => ({ ready: false }),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("./useDecisionRevision.svelte", () => ({
  useDecisionRevision: () => ({ state: { kind: "loading" } }),
}));
vi.mock("./threadComposerState.svelte", () => ({ useThreadComposerState: () => undefined }));

const eventOfKind = (kind: string) => {
  const id = createUlid(1000);
  return {
    id,
    sortPath: id,
    kind,
    rootPostId: "post",
    actorMemberId: null,
    decisionId: null,
  } as ConversationEvent;
};

test("unknown events render neither an activity row nor a reply skeleton", async () => {
  const target = document.createElement("div");
  const component = mount(ConversationEventRow, {
    target,
    props: { event: eventOfKind("futureEvent"), teamId: "circle", teamSlug: "circle" },
  });
  flushSync();

  try {
    expect(target.children.length).toBe(0);
    expect(target.textContent).toBe("");
  } finally {
    await unmount(component);
  }
});

test.each([
  ["postMentioned", 2],
  ["postResolved", 2],
  ["postDecisionUpdated", 2],
  ["futureEvent", 0],
  ["reply", 0],
])("connects only to supported activity neighbors: %s", async (kind, count) => {
  const target = document.createElement("div");
  const component = mount(ConversationEventRow, {
    target,
    props: {
      event: eventOfKind("postMentioned"),
      previousEvent: eventOfKind(kind),
      nextEvent: eventOfKind(kind),
      teamId: "circle",
      teamSlug: "circle",
    },
  });
  flushSync();

  try {
    expect(target.querySelectorAll('span[aria-hidden="true"]')).toHaveLength(count);
  } finally {
    await unmount(component);
  }
});

test.each(["postResolved", "postDecisionUpdated"])(
  "renders %s in the shared connected decision row",
  async (kind) => {
    const target = document.createElement("div");
    const component = mount(ConversationEventRow, {
      target,
      props: {
        event: eventOfKind(kind),
        previousEvent: eventOfKind("postMentioned"),
        nextEvent: eventOfKind("postDecisionUpdated"),
        teamId: "circle",
        teamSlug: "circle",
      },
    });
    flushSync();

    try {
      expect(target.querySelectorAll('span[aria-hidden="true"]')).toHaveLength(2);
      expect(target.textContent).toContain(
        kind === "postResolved" ? "resolved this conversation" : "updated this decision",
      );
    } finally {
      await unmount(component);
    }
  },
);
