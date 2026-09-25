import type { ConversationEvent } from "./types";
import { createUlid } from "@reintersect/database/ulid";
import { fireEvent, screen } from "@testing-library/svelte";
import { flushSync, mount, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import ConversationEventRow from "./ConversationEventRow.svelte";

const prefetch = vi.hoisted(() => vi.fn());

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  useZero: () => ({ context: {} }),
  usePrefetch: prefetch,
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
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ indefinite: "a clanker", title: "Clanker" }),
}));
vi.mock("./useDecisionRevision.svelte", () => ({
  useDecisionRevision: () => ({ state: { kind: "loading" } }),
}));
vi.mock("./threadComposerState.svelte", () => ({ useThreadComposerState: () => undefined }));
vi.mock("./Reply.svelte", () => ({ default: () => undefined }));
vi.mock("./Subreply.svelte", () => ({ default: () => undefined }));
vi.mock("./ThreadFooter.svelte", () => ({ default: () => undefined }));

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

const replyEvent = (id: string, repliesToId: string | null = null) =>
  ({
    id,
    sortPath: repliesToId === null ? id : `${repliesToId}${id}`,
    kind: "reply",
    rootPostId: "post",
    replyId: id,
    actorMemberId: null,
    decisionId: null,
    reply: { id, repliesToId },
  }) as unknown as ConversationEvent;

const selectedRootId = createUlid(1000);
const selectedSubreplyId = createUlid(2000);
const otherThreadId = createUlid(3000);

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
  ["agentExecutionStarted", 2],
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

test.each([
  [replyEvent(selectedRootId), true],
  [replyEvent(selectedSubreplyId, selectedRootId), true],
  [replyEvent(otherThreadId), false],
])("applies the selected-thread wash to %s", async (event, selected) => {
  const target = document.createElement("div");
  const component = mount(ConversationEventRow, {
    target,
    props: {
      event,
      teamId: "circle",
      teamSlug: "circle",
      selectedThreadId: selectedRootId,
    },
  });
  flushSync();

  try {
    const threadSurface = target.querySelector("[data-permalink-ring]");
    expect(threadSurface?.getAttribute("data-selected-thread")).toBe(String(selected));
    expect(threadSurface?.classList.contains("bg-brand-500/[0.08]")).toBe(selected);
    expect(threadSurface?.classList.contains("bg-muted/50")).toBe(!selected);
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

test.each([
  [
    "accessible",
    {
      id: "agent-run",
      title: "Release helper",
      messageCount: 3,
      lastMessageAt: 2000,
    },
    "/agents/agent-run",
  ],
  ["missing or inaccessible", null, null],
])(
  "renders agent execution activity with a %s conversation",
  async (_label, agentConversation, href) => {
    const target = document.createElement("div");
    document.body.append(target);
    const component = mount(ConversationEventRow, {
      target,
      props: {
        event: {
          ...eventOfKind("agentExecutionStarted"),
          agentConversation,
        } as ConversationEvent,
        previousEvent: eventOfKind("postMentioned"),
        nextEvent: eventOfKind("postDecisionUpdated"),
        teamId: "circle",
        teamSlug: "circle",
      },
    });
    flushSync();

    try {
      expect(target.textContent).toContain("started a clanker");
      expect(target.querySelectorAll('span[aria-hidden="true"]')).toHaveLength(2);
      if (href === null) {
        expect(target.querySelector("a")).toBeNull();
      } else {
        const link = screen.getByRole("link", { name: "a clanker" });
        expect(link.getAttribute("href")).toBe(href);
        const options = prefetch.mock.lastCall?.[0];
        expect(options().queries).toBeUndefined();
        await fireEvent.pointerEnter(link, { pointerType: "mouse" });
        flushSync();
        expect(options().queries).toBeDefined();
        expect(link.getAttribute("aria-expanded")).toBe("false");
        await fireEvent.pointerLeave(link, { pointerType: "mouse" });
        flushSync();
        expect(options().queries).toBeUndefined();
      }
    } finally {
      await unmount(component);
      target.remove();
    }
  },
);
