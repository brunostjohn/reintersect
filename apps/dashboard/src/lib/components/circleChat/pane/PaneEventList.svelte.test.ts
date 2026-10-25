import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PaneEventList from "./PaneEventList.svelte";

type Children = (anchor: unknown, ...values: Array<() => unknown>) => void;

interface ShellProps {
  readonly children?: Children;
}

interface OpenInvocation {
  readonly id: string;
  readonly postId: string | null;
}

interface StackProps {
  readonly invocations: ReadonlyArray<OpenInvocation>;
}

const world = vi.hoisted(() => ({
  rows: [] as unknown[],
  invocations: [] as ReadonlyArray<OpenInvocation>,
  stacks: [] as Array<ReadonlyArray<string>>,
}));

vi.mock("$lib/components/zero", async () => {
  const Fixture = (await import("./PaneEventListFixture.test.svelte")).default as unknown as (
    anchor: unknown,
    props: Record<string, unknown>,
  ) => unknown;

  return {
    ZeroVirtualList: (anchor: unknown, props: Record<string, unknown>) =>
      Fixture(anchor, Object.assign(props, { rows: world.rows })),
  };
});

vi.mock("$lib/components/circleChat/apps/invocations/AppInvocationMessages.svelte", () => ({
  default: (_anchor: unknown, props: StackProps) => {
    world.stacks.push(props.invocations.map(({ id }) => id));
  },
}));

vi.mock("$lib/components/chatSurface/chatExtras.svelte", () => ({
  provideChatExtras: () => ({
    has: () => false,
    invocations: {
      get atEnd() {
        return world.invocations;
      },
    },
  }),
}));

vi.mock("$lib/components/circleChat/chat/StagedMessages.svelte", () => ({
  default: () => undefined,
}));

vi.mock("$lib/components/circleChat/chat/ChatTypingSlot.svelte", () => ({
  default: () => undefined,
  CHAT_TYPING_SLOT_PX: 24,
}));

vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    surface: { kind: "circle", editKey: (messageId: string) => messageId },
    bindList: () => () => undefined,
  }),
}));

vi.mock("$lib/components/circleChat/chat/messageReactions.svelte", () => ({
  provideMessageReactions: () => undefined,
}));

vi.mock("./PaneEventRow.svelte", () => ({ default: () => undefined }));

vi.mock("./PaneOpening.svelte", () => ({ default: () => undefined }));

vi.mock("./PaneListMenu.svelte", () => ({
  default: (anchor: unknown, props: ShellProps) => props.children?.(anchor, () => ({})),
}));

vi.mock("./paneDecisionJumpState.svelte", () => ({
  usePaneDecisionJump: () => ({ current: undefined }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-kai", orgId: "org-1", userId: "user-kai" }),
}));

vi.mock("$lib/hooks", () => ({ usePermalinkHash: () => ({ id: null }) }));

vi.mock("$lib/stores/editDrafts.svelte", () => ({ editDrafts: { start: () => undefined } }));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", NoopResizeObserver);

const POST_ID = "post-video";

const renamed = {
  id: "event-renamed",
  kind: "postRenamed",
  rootPostId: POST_ID,
  parentId: null,
  sortPath: "event-renamed",
  replyId: null,
};

const mountPane = (rows: unknown[]) => {
  world.rows = rows;
  world.invocations = [
    { id: "from-this-pane", postId: POST_ID },
    { id: "from-the-stream", postId: null },
    { id: "from-another-pane", postId: "post-pricing" },
  ];
  render(PaneEventList, {
    teamId: "team-launch",
    teamSlug: "launch",
    postId: POST_ID,
    history: [],
    opening: null,
    decision: null,
    agreement: null,
    knownNonEmpty: rows.length > 0,
    onjump: () => undefined,
  });
  flushSync();
};

afterEach(() => {
  cleanup();
  world.rows = [];
  world.invocations = [];
  world.stacks = [];
});

describe("PaneEventList open app invocations", () => {
  it("keeps only the commands run from this conversation at the pane's end", () => {
    mountPane([renamed]);

    expect(world.stacks).toEqual([["from-this-pane"]]);
  });

  it("shows them under the empty state when the conversation has no events yet", () => {
    mountPane([]);

    expect(world.stacks).toEqual([["from-this-pane"]]);
  });
});
