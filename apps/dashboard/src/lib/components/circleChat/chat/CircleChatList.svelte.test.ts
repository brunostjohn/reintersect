import type { StreamCardSource } from "$lib/components/circleChat/rowSources";
import type { ChatListFixtureState } from "./ChatListRowsFixture.test.svelte";
import type { StreamCardFixtureSource } from "./StreamCardReaderFixture.test.svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cardRow,
  type FixturePerson,
  messageEntry,
  messageSource,
  PLAYGROUND_TEAM_ID,
  PLAYGROUND_TEAM_SLUG,
  reactionRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { scriptContent } from "$lib/story/chatPlayground/scriptContent";
import CircleChatList from "./CircleChatList.svelte";

type Children = (anchor: unknown, ...values: Array<() => unknown>) => void;

interface ShellProps {
  readonly children?: Children;
}

interface StackedInvocation {
  readonly id: string;
  readonly kind?: "Command" | "MessageAction";
  readonly postId: string | null;
}

interface StackProps {
  readonly invocations: ReadonlyArray<StackedInvocation>;
}

const world = vi.hoisted(() => ({
  rows: [] as unknown[],
  state: undefined as ChatListFixtureState | undefined,
  cards: new Map<string, StreamCardSource>(),
  gate: { settled: true },
  invocations: [] as ReadonlyArray<StackedInvocation>,
  stack: undefined as StackProps | undefined,
}));

vi.mock("$lib/components/zero", async () => {
  const Fixture = (await import("./ChatListRowsFixture.test.svelte")).default as unknown as (
    anchor: unknown,
    props: Record<string, unknown>,
  ) => unknown;

  return {
    ZeroVirtualList: (anchor: unknown, props: Record<string, unknown>) =>
      Fixture(anchor, Object.assign(props, { rows: world.rows, state: world.state })),
  };
});

vi.mock("./CircleChatEntry.svelte", async () => ({
  default: (await import("./ChatEntryFixture.test.svelte")).default,
}));

vi.mock("./StreamCardReader.svelte", async () => {
  const Fixture = (await import("./StreamCardReaderFixture.test.svelte")).default as unknown as (
    anchor: unknown,
    props: Record<string, unknown>,
  ) => unknown;
  const source = (postId: string): StreamCardFixtureSource => ({
    card: world.cards.get(postId),
    settled: world.gate.settled,
  });

  return {
    default: (anchor: unknown, props: Record<string, unknown>) =>
      Fixture(anchor, Object.assign(props, { source })),
  };
});

vi.mock("./RelatedCardReader.svelte", () => ({ default: () => undefined }));

vi.mock("./StreamCardsVeil.svelte", async () => ({
  default: (await import("./StreamCardsVeilFixture.test.svelte")).default,
}));

vi.mock("$lib/components/circleChat/quotes/ChatSelectionHost.svelte", () => ({
  default: (anchor: unknown, props: ShellProps) => props.children?.(anchor),
}));

vi.mock("./ChatListMenu.svelte", () => ({
  default: (anchor: unknown, props: ShellProps) => props.children?.(anchor, () => ({})),
}));

vi.mock("$lib/components/circleChat/apps/invocations/AppInvocationMessages.svelte", () => ({
  default: (_anchor: unknown, props: StackProps) => {
    world.stack = props;
  },
}));

vi.mock("./StagedMessages.svelte", () => ({ default: () => undefined }));

vi.mock("./ChatTypingSlot.svelte", () => ({
  default: () => undefined,
  CHAT_TYPING_SLOT_PX: 24,
}));

vi.mock("./chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    surface: { kind: "circle", editKey: (messageId: string) => messageId },
    bindList: () => () => undefined,
    dismissOnEscape: () => undefined,
  }),
}));

vi.mock("./chatReadState.svelte", () => ({
  useChatReadState: () => ({
    firstUnreadKey: null,
    idle: false,
    startupPending: false,
    markLatestRead: () => undefined,
  }),
}));

vi.mock("./messageReactions.svelte", () => ({ provideMessageReactions: () => undefined }));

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

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-kai", orgId: "org-1", userId: "user-kai" }),
}));

vi.mock("$lib/hooks", () => ({ usePermalinkHash: () => ({ id: null }) }));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartupReady: () => undefined }));

vi.mock("$lib/stores/editDrafts.svelte", () => ({ editDrafts: { start: () => undefined } }));

vi.mock("$app/navigation", () => ({ goto: () => Promise.resolve() }));

vi.mock("$app/state", () => ({
  page: { url: new URL("https://reintersect.test/circles/launch") },
}));

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };

const AT = Date.parse("2026-10-05T09:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface CardSeed {
  readonly conversation: string;
  readonly title: string;
}

const card = ({ conversation, title }: CardSeed) =>
  cardRow({
    conversation,
    title,
    titleSource: "machine",
    phase: "discussing",
    phaseSource: "machine",
    phaseChangedAt: AT - HOUR,
    createdAt: AT - HOUR,
    lastMessageAt: AT,
    whereStands: null,
    starter: KAI,
    members: [],
    statusChanges: [],
    commentCount: 3,
    agreed: null,
    decided: false,
  });

interface MessageSeed {
  readonly id: string;
  readonly text: string;
  readonly minutes: number;
}

const unfiled = ({ id, text, minutes }: MessageSeed) =>
  messageSource({
    id,
    person: THEO,
    text,
    createdAt: AT + minutes * MINUTE,
    postId: null,
    filing: "pending",
  });

const mountChat = () => {
  const first = $state(unfiled({ id: "m-1", text: "Shipping the demo video today", minutes: 0 }));
  const second = $state(unfiled({ id: "m-2", text: "The thumbnail needs a pass", minutes: 1 }));
  const third = $state(unfiled({ id: "m-3", text: "Captions are done", minutes: 2 }));
  const secondEntry = $state(messageEntry("entry-2", second));
  const rows = $state([
    messageEntry("entry-1", first),
    secondEntry,
    messageEntry("entry-3", third),
  ]);

  world.rows = rows;
  render(CircleChatList, {
    teamId: PLAYGROUND_TEAM_ID,
    teamSlug: PLAYGROUND_TEAM_SLUG,
    jumpButton: false,
  });
  flushSync();

  return { first, second, third, secondEntry, rows };
};

const tagOf = (messageId: string) =>
  screen.getByTestId(messageId).querySelector<HTMLElement>('[data-part="tag"]');

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", NoopResizeObserver);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  world.rows = [];
  world.state = undefined;
  world.cards = new Map();
  world.gate = { settled: true };
  world.invocations = [];
  world.stack = undefined;
});

describe("CircleChatList rows", () => {
  it("repaints a mounted row and its neighbour when the message is edited in place", () => {
    const chat = mountChat();

    expect(screen.getByTestId("m-1").textContent).toContain("Shipping the demo video today");
    expect(screen.getByTestId("m-1").dataset.edited).toBe("no");

    Object.assign(chat.first, {
      content: scriptContent("Shipping the demo video tomorrow"),
      editedAt: AT + 5 * MINUTE,
      updatedAt: AT + 5 * MINUTE,
    });
    flushSync();

    expect(screen.getByTestId("m-1").textContent).toContain("Shipping the demo video tomorrow");
    expect(screen.getByTestId("m-1").dataset.edited).toBe("yes");
    expect(screen.getByTestId("m-2").dataset.previous).toBe("Shipping the demo video tomorrow");
  });

  it("gives a compact continuation row its tag when filed, follows the card and a move, and drops it when unfiled", () => {
    const chat = mountChat();
    const video = $state(card({ conversation: "video", title: "Launch video" }));
    const pricing = $state(card({ conversation: "pricing", title: "Pricing page copy" }));
    world.cards = new Map([
      [video.id, video],
      [pricing.id, pricing],
    ]);

    expect(screen.getByTestId("m-2").dataset.grouped).toBe("yes");
    expect(tagOf("m-2")).toBeNull();

    Object.assign(chat.second, { postId: video.id, filing: "machine" });
    flushSync();

    expect(tagOf("m-2")?.textContent).toContain("Launch video");
    expect(tagOf("m-2")?.dataset.placement).toBe("line");
    expect(tagOf("m-3")).toBeNull();

    Object.assign(video, { titleText: "Launch video, final cut", phase: "agreed" });
    flushSync();

    expect(tagOf("m-2")?.textContent).toContain("Launch video, final cut");
    expect(tagOf("m-2")?.dataset.phase).toBe("agreed");

    const moved = $state(
      messageSource({
        id: "m-2",
        person: THEO,
        text: "The thumbnail needs a pass",
        createdAt: AT + MINUTE,
        postId: pricing.id,
        filing: "corrected",
      }),
    );
    Object.assign(chat.secondEntry, { message: moved });
    flushSync();

    expect(tagOf("m-2")?.textContent).toContain("Pricing page copy");
    expect(tagOf("m-2")?.dataset.placement).toBe("line");

    Object.assign(moved, { postId: null });
    flushSync();

    expect(tagOf("m-2")).toBeNull();
    expect(screen.getByTestId("m-2").dataset.grouped).toBe("yes");
  });

  it("holds a filed row until its card read settles, then paints it labelled", () => {
    const gate = $state({ settled: false });
    const video = $state(card({ conversation: "video", title: "Launch video" }));
    const filed = $state(
      messageSource({
        id: "m-4",
        person: THEO,
        text: "Final cut is up",
        createdAt: AT + 3 * MINUTE,
        postId: video.id,
        filing: "machine",
      }),
    );
    world.gate = gate;
    world.cards = new Map([[video.id, video]]);
    const chat = mountChat();

    chat.rows.push(messageEntry("entry-4", filed));
    flushSync();

    expect(document.querySelector('[data-vrow-key="m-4"]')).toBeNull();
    expect(screen.getByTestId("circle-chat-scroll").style.visibility).toBe("");

    gate.settled = true;
    flushSync();

    expect(document.querySelector('[data-vrow-key="m-4"]')).not.toBeNull();
    expect(tagOf("m-4")?.textContent).toContain("Launch video");
  });

  it("keeps a painted row as it was while it moves into a conversation still loading", () => {
    const gate = $state({ settled: true });
    const video = $state(card({ conversation: "video", title: "Launch video" }));
    world.gate = gate;
    world.cards = new Map([[video.id, video]]);
    const chat = mountChat();

    gate.settled = false;
    Object.assign(chat.second, { postId: video.id, filing: "machine" });
    flushSync();

    expect(screen.getByTestId("m-2").textContent).toContain("The thumbnail needs a pass");
    expect(screen.getByTestId("m-2").dataset.grouped).toBe("yes");
    expect(tagOf("m-2")).toBeNull();

    gate.settled = true;
    flushSync();

    expect(tagOf("m-2")?.textContent).toContain("Launch video");
  });

  it("veils the opening window until its cards settle", () => {
    const gate = $state({ settled: false });
    const video = $state(card({ conversation: "video", title: "Launch video" }));
    const rows = $state([
      messageEntry(
        "entry-1",
        messageSource({
          id: "m-1",
          person: THEO,
          text: "Shipping the demo video today",
          createdAt: AT,
          postId: video.id,
          filing: "machine",
        }),
      ),
    ]);
    world.gate = gate;
    world.cards = new Map([[video.id, video]]);
    world.rows = rows;
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });

    render(CircleChatList, {
      teamId: PLAYGROUND_TEAM_ID,
      teamSlug: PLAYGROUND_TEAM_SLUG,
      jumpButton: false,
    });
    flushSync();

    expect(screen.getByTestId("circle-chat-scroll").style.visibility).toBe("hidden");
    expect(screen.queryByTestId("m-1")).toBeNull();

    gate.settled = true;
    flushSync();

    expect(screen.getByTestId("circle-chat-scroll").style.visibility).toBe("hidden");

    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    flushSync();

    expect(screen.getByTestId("circle-chat-scroll").style.visibility).toBe("");
    expect(tagOf("m-1")?.textContent).toContain("Launch video");
  });

  it("keeps one skeleton up on every frame from a permalink landing until the landed cards release it", () => {
    const gate = $state({ settled: true });
    const video = $state(card({ conversation: "video", title: "Launch video" }));
    const state = $state<ChatListFixtureState>({
      provenEnd: true,
      complete: true,
      openingPending: false,
    });
    world.gate = gate;
    world.cards = new Map([[video.id, video]]);
    world.state = state;
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    const chat = mountChat();
    const scroll = screen.getByTestId("circle-chat-scroll");
    const nextFrame = () => {
      vi.advanceTimersToNextFrame();
      flushSync();
    };

    expect(screen.queryByTestId("stream-cards-veil")).toBeNull();

    state.openingPending = true;
    gate.settled = false;
    chat.rows.splice(
      0,
      chat.rows.length,
      messageEntry(
        "entry-landed",
        messageSource({
          id: "m-landed",
          person: THEO,
          text: "Here is the cut",
          createdAt: AT + HOUR,
          postId: video.id,
          filing: "machine",
        }),
      ),
    );
    flushSync();

    const skeleton = screen.getByTestId("stream-cards-veil");
    const steps = [
      () => nextFrame(),
      () => {
        state.openingPending = false;
        flushSync();
      },
      () => nextFrame(),
      () => {
        gate.settled = true;
        flushSync();
      },
      () => nextFrame(),
    ];

    for (const step of steps) {
      expect(screen.getByTestId("stream-cards-veil")).toBe(skeleton);
      expect(scroll.style.visibility).toBe("hidden");
      step();
    }

    expect(screen.getByTestId("stream-cards-veil")).toBe(skeleton);

    nextFrame();

    expect(screen.queryByTestId("stream-cards-veil")).toBeNull();
    expect(skeleton.isConnected).toBe(false);
    expect(scroll.style.visibility).toBe("");
    expect(tagOf("m-landed")?.textContent).toContain("Launch video");
  });

  it("hands a warm landing straight back without veiling it", () => {
    const video = $state(card({ conversation: "video", title: "Launch video" }));
    const state = $state<ChatListFixtureState>({
      provenEnd: true,
      complete: true,
      openingPending: true,
    });
    world.cards = new Map([[video.id, video]]);
    world.state = state;
    const chat = mountChat();

    expect(screen.getByTestId("stream-cards-veil")).not.toBeNull();

    Object.assign(chat.second, { postId: video.id, filing: "machine" });
    state.openingPending = false;
    flushSync();

    expect(screen.queryByTestId("stream-cards-veil")).toBeNull();
    expect(screen.getByTestId("circle-chat-scroll").style.visibility).toBe("");
    expect(tagOf("m-2")?.textContent).toContain("Launch video");
  });

  it("shows a reaction added to a mounted row and clears it when removed", () => {
    const chat = mountChat();

    expect(screen.getByTestId("m-3").dataset.reactions).toBe("0");

    Object.assign(chat.third, {
      reactions: [reactionRow({ id: "reaction-1", emoji: "👍", person: KAI })],
    });
    flushSync();

    expect(screen.getByTestId("m-3").dataset.reactions).toBe("1");

    Object.assign(chat.third, { reactions: [] });
    flushSync();

    expect(screen.getByTestId("m-3").dataset.reactions).toBe("0");
  });

  it("drops a row that leaves the list and regroups the row after it", () => {
    const chat = mountChat();

    expect(screen.getByTestId("m-2").dataset.grouped).toBe("yes");

    chat.rows.splice(0, 1);
    flushSync();

    expect(screen.queryByTestId("m-1")).toBeNull();
    expect(screen.getByTestId("m-2").dataset.grouped).toBe("no");
    expect(screen.getByTestId("m-3").dataset.previous).toBe("The thumbnail needs a pass");
  });
});

const stackedIds = () => world.stack?.invocations.map(({ id }) => id);

describe("CircleChatList open app invocations", () => {
  it("leaves commands run from a conversation pane to that pane and keeps message actions", () => {
    world.invocations = [
      { id: "from-stream", kind: "Command", postId: null },
      { id: "from-pane", kind: "Command", postId: "post-video" },
      { id: "on-a-filed-message", kind: "MessageAction", postId: "post-video" },
    ];
    mountChat();

    expect(stackedIds()).toEqual(["from-stream", "on-a-filed-message"]);
  });

  it("drops the thinking row in the same update that loads its answer", () => {
    world.invocations = [{ id: "invocation-deploy", kind: "Command", postId: null }];
    const chat = mountChat();

    expect(stackedIds()).toEqual(["invocation-deploy"]);

    chat.rows.push(
      messageEntry("entry-4", {
        ...unfiled({ id: "m-4", text: "api 4211 is live", minutes: 3 }),
        appInvocationResult: {
          id: "invocation-deploy",
          kind: "Command",
          name: "deploy",
          installId: "install-deploys",
          optionsSummary: "api · prod",
          invokerMemberId: "member-kai",
        },
      }),
    );
    flushSync();

    expect(stackedIds()).toEqual([]);
    expect(screen.getByTestId("m-4")).not.toBeNull();
  });
});

describe("CircleChatList jump to latest", () => {
  const jumpButton = () => screen.getByLabelText(m.ui_scroll_button_latest());

  const mountLoading = () => {
    const state = $state<ChatListFixtureState>({
      provenEnd: false,
      complete: false,
      openingPending: false,
    });
    const rows = $state<unknown[]>([]);

    world.rows = rows;
    world.state = state;
    const { component } = render(CircleChatList, {
      teamId: PLAYGROUND_TEAM_ID,
      teamSlug: PLAYGROUND_TEAM_SLUG,
    });
    flushSync();

    return { component, state, rows };
  };

  const loadedRow = () =>
    messageEntry(
      "entry-1",
      unfiled({ id: "m-1", text: "Shipping the demo video today", minutes: 0 }),
    );

  it("stays hidden while the first page loads and while a landing is veiled", () => {
    const chat = mountLoading();

    expect(chat.component.isAwayFromLatest()).toBe(false);
    expect(jumpButton().getAttribute("aria-hidden")).toBe("true");

    chat.rows.push(loadedRow());
    chat.state.openingPending = true;
    flushSync();

    expect(chat.component.isAwayFromLatest()).toBe(false);
    expect(jumpButton().getAttribute("aria-hidden")).toBe("true");
  });

  it("stays hidden once the newest page lands at the end", () => {
    const chat = mountLoading();

    chat.rows.push(loadedRow());
    Object.assign(chat.state, { provenEnd: true, complete: true });
    flushSync();

    expect(chat.component.isAwayFromLatest()).toBe(false);
    expect(jumpButton().getAttribute("aria-hidden")).toBe("true");
  });

  it("shows once loaded rows stop short of the newest message", () => {
    const chat = mountLoading();

    chat.rows.push(loadedRow());
    flushSync();

    expect(chat.component.isAwayFromLatest()).toBe(true);
    expect(jumpButton().hasAttribute("aria-hidden")).toBe(false);
  });
});
