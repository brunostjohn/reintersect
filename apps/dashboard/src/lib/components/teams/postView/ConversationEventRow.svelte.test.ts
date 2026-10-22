import type { JSONContent } from "@tiptap/core";
import type { ConversationEvent, FiledReply } from "./types";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { makeAgentBlockNode } from "@reintersect/tiptap/isomorphic";
import { fireEvent, screen } from "@testing-library/svelte";
import { flushSync, mount, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import AgentReplyDecisionBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte";
import AgentReplyRunBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import ConversationEventRow from "./ConversationEventRow.svelte";

const prefetch = vi.hoisted(() => vi.fn());

const blockStub = vi.hoisted(
  () => (testId: string) => (anchor: ChildNode, props: { id: string }) => {
    const element = document.createElement("div");
    element.dataset.testid = testId;
    element.dataset.id = props.id;
    anchor.before(element);
  },
);

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
  Timestamp: () => undefined,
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
  useHover: () => ({ attachment: () => undefined, current: false }),
  useCommentReadObserver: () => ({ attachment: () => undefined, loaded: false, seen: false }),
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
vi.mock("./ReplySubscriptionIndicator.svelte", () => ({ default: () => undefined }));
vi.mock("./ReplyReactionList.svelte", () => ({ default: () => undefined }));
vi.mock("./ReplyDropdownContents.svelte", () => ({ default: () => undefined }));
vi.mock("./DeleteReplyDialog.svelte", () => ({ default: () => undefined }));
vi.mock("./EditCommentEditor.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/ui/RowAvatar.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/textReactions/ReplyTextReactions.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/textReactions/TextReactionMarkers.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/textReactions/useReplyTextReactions.svelte", () => ({
  useReplyTextReactions: () => ({
    anchors: { attachment: () => undefined },
    target: { kind: "reply", id: "reply" },
    bodyAttributes: { "data-anchor-kind": "reply" },
  }),
}));
vi.mock("./hints", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./hints")>()),
  ReplyHint: () => undefined,
}));
vi.mock("./postReferenceHost.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./postReferenceHost.svelte")>()),
  provideReplyReferenceHost: () => undefined,
}));
vi.mock("./postVideoMoments.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./postVideoMoments.svelte")>()),
  usePostVideoMoments: () => undefined,
}));
vi.mock("$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte", () => ({
  default: blockStub("agent-reply-run-block"),
}));
vi.mock("$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte", () => ({
  default: blockStub("agent-reply-decision-block"),
}));

const AGENT_BLOCK_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/agent-block-adapter");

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
    reply: { id, postId: "post", repliesToId },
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
      ...turnStateFixture({ id: "agent-run", messageCount: 3 }),
      lastMessageAt: 2000,
    },
    "/agents/agent-run",
  ],
  ["missing or inaccessible", null, null],
])(
  "renders agent execution activity with a %s conversation",
  async (_label, agentConversation, href) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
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
        await fireEvent.pointerMove(link, { pointerType: "mouse", movementX: 3 });
        vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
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
      vi.useRealTimers();
    }
  },
);

const MEMBER_ID = "member-maya";

interface ReplyOptions {
  author: "agent" | "member";
  content: JSONContent;
}

const replyOf = ({ author, content }: ReplyOptions) =>
  ({
    id: "reply-agent",
    postId: "post",
    repliesToId: null,
    authorId: author === "agent" ? CIRCLE_AGENT_ACTOR_ID : MEMBER_ID,
    author:
      author === "agent"
        ? {
            id: CIRCLE_AGENT_ACTOR_ID,
            kind: "agent",
            displayName: "Reintersect",
            avatarUrl: null,
            member: null,
            appStream: null,
          }
        : {
            id: MEMBER_ID,
            kind: "member",
            member: { id: MEMBER_ID, user: { id: "user-maya", name: "Maya Okafor" } },
            appStream: null,
          },
    triggeredByMemberId: author === "agent" ? MEMBER_ID : null,
    content,
    createdAt: 1000,
    updatedAt: 1000,
    editedAt: null,
    reactions: [],
    subscribers: [],
  }) as unknown as FiledReply;

const renderReply = async (reply: FiledReply) => {
  const { default: Reply } =
    await vi.importActual<typeof import("./Reply.svelte")>("./Reply.svelte");
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(Reply, {
    target,
    props: { reply, teamId: "circle", teamSlug: "circle", onDeleted: () => undefined },
    context: new Map<unknown, unknown>([
      [AUTH_CTX_KEY, { memberId: MEMBER_ID, orgId: "organization" }],
      [AGENT_BLOCK_ADAPTER_KEY, { Run: AgentReplyRunBlock, Decision: AgentReplyDecisionBlock }],
    ]),
  });
  flushSync();

  const dispose = async () => {
    await unmount(component);
    target.remove();
  };

  return { target, dispose };
};

const paragraphContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The flag ships Friday." }] }],
};

const editAction = (target: HTMLElement) =>
  target.querySelector(`[aria-label="${m.common_actions_edit()}"]`);

test("an agent reply shows the mark avatar and the agent chip and offers no edit action", async () => {
  const { target, dispose } = await renderReply(
    replyOf({ author: "agent", content: paragraphContent }),
  );

  try {
    expect(target.querySelector('svg[viewBox="0 0 342 369"]')).not.toBeNull();
    expect(target.textContent).toContain(m.common_labels_reintersect());
    expect(target.querySelector('[role="img"][aria-label="Clanker"]')).not.toBeNull();
    expect(editAction(target)).toBeNull();
  } finally {
    await dispose();
  }
});

test("the member who wrote a reply is offered the edit action", async () => {
  const { target, dispose } = await renderReply(
    replyOf({ author: "member", content: paragraphContent }),
  );

  try {
    expect(target.querySelector('svg[viewBox="0 0 342 369"]')).toBeNull();
    expect(editAction(target)).not.toBeNull();
  } finally {
    await dispose();
  }
});

test("a reply that is only a decision block has no empty paragraph before the block", async () => {
  const { target, dispose } = await renderReply(
    replyOf({
      author: "agent",
      content: {
        type: "doc",
        content: [makeAgentBlockNode({ kind: "decision", id: "decision-run" })],
      },
    }),
  );

  try {
    const body = target.querySelector<HTMLElement>('[data-anchor-kind="reply"]');
    const frame = body?.querySelector<HTMLElement>('[data-type="agentBlock"]');
    const block = frame?.querySelector<HTMLElement>('[data-testid="agent-reply-decision-block"]');

    expect(frame?.dataset.kind).toBe("decision");
    expect(block?.dataset.id).toBe("decision-run");
    expect(body?.querySelectorAll("p")).toHaveLength(0);
    expect(body?.textContent?.trim()).toBe("");
  } finally {
    await dispose();
  }
});
