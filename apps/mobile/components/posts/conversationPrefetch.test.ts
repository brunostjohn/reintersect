/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { Zero } from "@/lib/prefetch/types";
import {
  conversationPrefetchJob,
  conversationSurfaceOf,
  legacyConversationPage,
} from "./conversationPrefetch";

jest.mock("@reintersect/zero", () => {
  const named = (name: string) => (args: unknown) => ({ name, args });

  return {
    queries: {
      events: {
        conversationEvents: named("events.conversationEvents"),
        conversationEventByRowKey: named("events.conversationEventByRowKey"),
      },
      posts: { reference: named("posts.reference"), thisPost: named("posts.thisPost") },
      circleChat: {
        membership: named("circleChat.membership"),
        paneEvent: named("circleChat.paneEvent"),
      },
      ai: { conversationsForPost: named("ai.conversationsForPost") },
      conversationNudges: {
        dismissalsForPost: named("conversationNudges.dismissalsForPost"),
      },
    },
  };
});
jest.mock("@/components/zero", () => ({ ZERO_LIST_PAGE_SIZE: 20 }));
jest.mock("@/components/circleChat/circleChatPrefetchJobs", () => ({
  conversationPanePrefetchJob: ({ postId }: { postId: string }) => ({
    run: () => [{ cleanup: jest.fn(), pane: postId }],
  }),
}));

interface NamedQuery {
  readonly name: string;
  readonly args: unknown;
}

interface EventRow {
  readonly id: string;
  readonly sortPath: string;
}

const fakeZero = () => {
  const listeners: Array<(row: EventRow | undefined) => void> = [];
  const preload = jest.fn((_query: NamedQuery) => ({ cleanup: jest.fn() }));
  const materialize = jest.fn((_query: NamedQuery) => ({
    addListener: (listener: (row: EventRow | undefined) => void) => {
      listeners.push(listener);

      return jest.fn();
    },
    destroy: jest.fn(),
  }));

  return {
    zero: { preload, materialize } as unknown as Zero,
    names: () => preload.mock.calls.map(([query]) => query.name),
    queries: () => preload.mock.calls.map(([query]) => query),
    materialized: () => materialize.mock.calls.map(([query]) => query),
    emit: (row: EventRow | undefined) => {
      for (const listener of listeners) listener(row);
    },
  };
};

const argsJson = (query: unknown) => JSON.stringify((query as NamedQuery).args);

describe("legacyConversationPage", () => {
  it("matches useConversationEvents' first page byte for byte", () => {
    expect(
      argsJson(
        legacyConversationPage({
          postId: "post-1",
          teamId: "team-1",
          dir: "forward",
          start: null,
          limit: 20,
        }),
      ),
    ).toBe(
      JSON.stringify({
        dir: "forward",
        limit: 20,
        postId: "post-1",
        teamId: "team-1",
        start: null,
        inclusive: false,
      }),
    );
  });

  it("is inclusive only for the forward page from a landing row", () => {
    const start = { id: "event-1", sortPath: "a" };

    expect(
      JSON.parse(
        argsJson(
          legacyConversationPage({ postId: "p", teamId: "t", dir: "forward", start, limit: 20 }),
        ),
      ).inclusive,
    ).toBe(true);
    expect(
      JSON.parse(
        argsJson(
          legacyConversationPage({ postId: "p", teamId: "t", dir: "backward", start, limit: 20 }),
        ),
      ).inclusive,
    ).toBe(false);
  });
});

describe("conversationSurfaceOf", () => {
  it("follows the route's chat or legacy decision", () => {
    expect(
      conversationSurfaceOf({ chatEnabled: false, team: { kind: "chat", external: false } }),
    ).toBe("legacy");
    expect(conversationSurfaceOf({ chatEnabled: true, team: undefined })).toBe("unknown");
    expect(
      conversationSurfaceOf({ chatEnabled: true, team: { kind: "posts", external: false } }),
    ).toBe("legacy");
    expect(
      conversationSurfaceOf({ chatEnabled: true, team: { kind: "chat", external: true } }),
    ).toBe("unknown");
    expect(
      conversationSurfaceOf({ chatEnabled: true, team: { kind: "chat", external: false } }),
    ).toBe("chat");
  });
});

describe("conversationPrefetchJob", () => {
  it("keys by post, surface and reply, never by priority", () => {
    const intent = conversationPrefetchJob({ postId: "p", surface: "chat", replyId: "r" });
    const visible = conversationPrefetchJob(
      { postId: "p", surface: "chat", replyId: "r" },
      "visible",
    );

    expect(intent.key).toBe(visible.key);
    expect(visible.priority).toBe("visible");
  });

  it("only resolves the post when the circle is unknown", () => {
    const fake = fakeZero();

    conversationPrefetchJob({ postId: "p", surface: "unknown" }).run(fake.zero);

    expect(fake.names()).toEqual([
      "posts.reference",
      "posts.thisPost",
      "conversationNudges.dismissalsForPost",
    ]);
  });

  it("adds the pane and its reply landing for chat circles", () => {
    const fake = fakeZero();
    const handles = conversationPrefetchJob({
      postId: "p",
      teamId: "t",
      surface: "chat",
      replyId: "r",
    }).run(fake.zero);

    expect(fake.names()).toEqual([
      "posts.reference",
      "posts.thisPost",
      "conversationNudges.dismissalsForPost",
      "circleChat.membership",
      "ai.conversationsForPost",
      "circleChat.paneEvent",
    ]);
    expect(handles).toContainEqual(expect.objectContaining({ pane: "p" }));
  });

  it("lands legacy replies on the target row, then preloads both pages", () => {
    const fake = fakeZero();

    conversationPrefetchJob({ postId: "p", teamId: "t", surface: "legacy", replyId: "r" }).run(
      fake.zero,
    );

    expect(fake.materialized()).toEqual([
      {
        name: "events.conversationEventByRowKey",
        args: { postId: "p", teamId: "t", rowKey: "r" },
      },
    ]);

    fake.emit({ id: "event-1", sortPath: "a" });

    expect(fake.queries().slice(-2)).toEqual([
      legacyConversationPage({
        postId: "p",
        teamId: "t",
        dir: "forward",
        start: { id: "event-1", sortPath: "a" },
        limit: 20,
      }),
      legacyConversationPage({
        postId: "p",
        teamId: "t",
        dir: "backward",
        start: { id: "event-1", sortPath: "a" },
        limit: 20,
      }),
    ]);
  });
});
