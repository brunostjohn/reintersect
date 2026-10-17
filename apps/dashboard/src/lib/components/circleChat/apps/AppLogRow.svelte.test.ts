import type { AppLogEvent, AppLogNeighbour } from "./types";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postCountsFixture } from "$lib/story/turnStateFixtures";
import AppLogRowHarness from "./AppLogRowHarness.test.svelte";

const world = vi.hoisted(() => ({
  avatars: 0,
  opened: [] as Array<string>,
  threads: new Map<string, unknown>(),
  cards: new Map<string, unknown>(),
  queries: [] as Array<{ readonly queryName: string; readonly postId: string }>,
}));

vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    emphasis: () => "full",
    depthOf: () => undefined,
    returnDepthOf: () => undefined,
    isFocused: () => false,
    trackRow: () => undefined,
    toggleFocus: () => undefined,
    preview: () => undefined,
    clearFocus: () => undefined,
  }),
}));

vi.mock("./appLogState.svelte", () => ({
  useAppLog: () => ({
    menu: {
      isOpenFor: () => false,
      register: () => () => undefined,
      openFrom: () => undefined,
    },
    actions: {
      claimArrival: () => false,
      open: (postId: string) => {
        world.opened.push(postId);
      },
      openHref: (postId: string) => `/circles/product/app-streams?c=${postId}`,
    },
    expansion: { isOpen: () => false, wasOpened: () => false, set: () => undefined },
    hoverPill: { current: false },
  }),
}));

vi.mock("./appLogReactions.svelte", () => ({
  useAppLogReactions: () => ({ react: () => undefined, unreact: () => undefined }),
}));

vi.mock("./AppLogRowPill.svelte", () => ({ default: () => undefined }));

vi.mock("$lib/components/circleChat/chat/ChatReactions.svelte", () => ({
  default: () => undefined,
}));

vi.mock("$lib/components/identity", () => ({
  ActorAvatar: () => {
    world.avatars += 1;
  },
}));

interface MockQuery {
  readonly query: { readonly queryName: string };
  readonly args: { readonly postId: string };
}

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (request: () => MockQuery | undefined) => {
    const named = request();

    if (named === undefined) return { current: undefined };

    const { query, args } = named;
    const rows = query.queryName === "circleChat.streamCard" ? world.cards : world.threads;

    world.queries.push({ queryName: query.queryName, postId: args.postId });

    return {
      get current() {
        return rows.get(args.postId);
      },
    };
  },
}));

vi.mock("$lib/hooks", () => ({
  useHover: () => ({ current: false, attachment: () => undefined }),
  useRowInteractive: () => ({ ready: false }),
}));

const NOW = Date.UTC(2026, 9, 13, 12, 0);

const MINUTE = 60_000;

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface EventSeed {
  readonly key: string;
  readonly postId: string;
  readonly title: string;
  readonly text: string;
  readonly minutesAgo: number;
  readonly moved: boolean;
}

const eventOf = ({ key, postId, title, text, minutesAgo, moved }: EventSeed): AppLogEvent => ({
  key,
  createdAt: NOW - minutesAgo * MINUTE,
  appStreamId: "stream-github",
  identity: { kind: "app", name: "GitHub" } as unknown as AppLogEvent["identity"],
  name: "GitHub",
  text,
  content: paragraph(text),
  memoKey: `${key}:${NOW}`,
  expandable: false,
  thread: { id: postId, title, moved, anchorEntryId: null },
  target: { kind: "post", postId },
  reactions: [],
});

const placed = (event: AppLogEvent): AppLogNeighbour => ({
  id: event.key,
  appStreamId: event.appStreamId,
  postId: event.thread.id,
  createdAt: event.createdAt,
});

const CONVERSATION = eventOf({
  key: "event-merged",
  postId: "post-1842",
  title: "Add retry to webhook ingest",
  text: "Merged into main by Bruno.",
  minutesAgo: 3,
  moved: true,
});

const SAME_CONVERSATION = eventOf({
  key: "event-approved",
  postId: "post-1842",
  title: "Add retry to webhook ingest",
  text: "Austin approved the changes.",
  minutesAgo: 4,
  moved: true,
});

const TOPIC = eventOf({
  key: "event-ci",
  postId: "post-ci-main",
  title: "CI on main",
  text: "Checks passed on 9f8e7d6.",
  minutesAgo: 5,
  moved: false,
});

const mountRows = () => {
  const { container } = render(AppLogRowHarness, {
    now: NOW,
    rows: [
      { event: CONVERSATION, previous: undefined },
      { event: SAME_CONVERSATION, previous: placed(CONVERSATION) },
      { event: TOPIC, previous: placed(SAME_CONVERSATION) },
    ],
  });
  flushSync();

  const rowOf = (key: string) => {
    const row = container.querySelector<HTMLElement>(`[data-app-log-row="${key}"]`);

    if (!row) throw new Error(`Expected the ${key} row`);

    return row;
  };

  return {
    conversation: rowOf(CONVERSATION.key),
    sameConversation: rowOf(SAME_CONVERSATION.key),
    topic: rowOf(TOPIC.key),
  };
};

beforeEach(() => {
  world.avatars = 0;
  world.opened.length = 0;
  world.threads.clear();
  world.cards.clear();
  world.queries.length = 0;
});

afterEach(cleanup);

describe("AppLogRow app icon", () => {
  it("leads every row with its app's icon inside the row's text control", () => {
    const rows = Object.values(mountRows());

    expect(world.avatars).toBe(3);
    expect(
      rows.every((row) => row.querySelector("[data-app-log-text] [data-app-log-icon]") !== null),
    ).toBe(true);
  });

  it("names the app on the run's first row only and hides the repeated icons from readers", () => {
    const { conversation, sameConversation, topic } = mountRows();
    const iconOf = (row: HTMLElement) => row.querySelector("[data-app-log-icon]");

    expect(conversation.dataset.appLogRunStart).toBe("");
    expect(conversation.querySelector("[data-app-log-app]")?.textContent).toBe("GitHub");
    expect(iconOf(conversation)?.hasAttribute("aria-hidden")).toBe(false);

    for (const row of [sameConversation, topic]) {
      expect(row.dataset.appLogRunStart).toBeUndefined();
      expect(row.querySelector("[data-app-log-app]")).toBeNull();
      expect(iconOf(row)?.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("AppLogRow topic slot", () => {
  it("links a conversation's row to the conversation, with no glyph before its title", async () => {
    const { conversation } = mountRows();
    const open = conversation.querySelector<HTMLAnchorElement>(
      '[data-app-log-topic="conversation"] a[data-app-log-open]',
    );

    expect(open?.getAttribute("href")).toContain("c=post-1842");
    expect(open?.getAttribute("aria-label")).toBe(
      m.circle_chat_label_open({ title: CONVERSATION.thread.title }),
    );
    expect(open?.firstElementChild?.textContent).toBe(CONVERSATION.thread.title);
    expect(conversation.querySelector("[data-app-log-topic] [data-phase]")).toBeNull();

    if (open) await fireEvent.click(open);

    expect(world.opened).toStrictEqual(["post-1842"]);
  });

  it("shows a topic without a conversation as quiet text that focuses its events", () => {
    const { topic } = mountRows();
    const tag = topic.querySelector<HTMLElement>('[data-app-log-topic="topic"] [data-switch-tag]');

    expect(tag?.dataset.variant).toBe("inline");
    expect(tag?.textContent).toContain(TOPIC.thread.title);
    expect(topic.querySelector("a[data-app-log-open]")).toBeNull();
  });

  it("names a topic's event count once its thread's counts have loaded", () => {
    world.threads.set(TOPIC.thread.id, {
      id: TOPIC.thread.id,
      ...postCountsFixture({ id: TOPIC.thread.id, commentCount: 3, appEventCount: 4 }),
    });

    const { topic } = mountRows();
    const tag = topic.querySelector<HTMLElement>("[data-switch-tag]");

    expect(
      world.queries.filter(({ queryName }) => queryName === "appStreams.conversationByPostId"),
    ).toStrictEqual([{ queryName: "appStreams.conversationByPostId", postId: "post-ci-main" }]);
    expect(tag?.getAttribute("aria-label")).toBe(
      m.circles_apps_log_topic_label({ title: TOPIC.thread.title, count: 4 }),
    );
  });

  it("falls back to the plain focus label while the thread's counts are loading", () => {
    const { topic } = mountRows();
    const tag = topic.querySelector<HTMLElement>("[data-switch-tag]");

    expect(tag?.getAttribute("aria-label")).toBe(
      m.circle_chat_switch_tag_focus({ title: TOPIC.thread.title }),
    );
  });

  it("names a thread after its conversation card once the card has loaded", () => {
    world.cards.set("post-1842", { id: "post-1842", titleText: "Webhook retries" });

    const { conversation, topic } = mountRows();
    const open = conversation.querySelector<HTMLAnchorElement>("a[data-app-log-open]");

    expect(open?.firstElementChild?.textContent).toBe("Webhook retries");
    expect(topic.querySelector("[data-switch-tag]")?.textContent).toContain(TOPIC.thread.title);
    expect(
      world.queries.filter(({ queryName }) => queryName === "circleChat.streamCard"),
    ).not.toContainEqual({ queryName: "circleChat.streamCard", postId: TOPIC.thread.id });
    expect(
      world.queries.filter(({ queryName }) => queryName === "appStreams.conversationByPostId"),
    ).not.toContainEqual({
      queryName: "appStreams.conversationByPostId",
      postId: CONVERSATION.thread.id,
    });
  });

  it("marks a row that continues the topic above with a rail instead of a label", () => {
    const { sameConversation } = mountRows();

    expect(sameConversation.querySelector("[data-app-log-topic]")).toBeNull();
    expect(sameConversation.querySelector("[data-app-log-rail]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});
