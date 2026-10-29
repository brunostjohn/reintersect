import { dehydrate, QueryClient } from "@tanstack/svelte-query";
import { Duration } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shouldPersistQuery } from "$lib/queryPersistence";
import { prefetchStoryProjection, STORY_PROJECTION_TTL } from "./storyProjectionCache";

const calls = vi.hoisted(() => ({ snapshots: [] as Array<{ readonly storyId: string }> }));

vi.mock("$lib/stories/collab/storyClientEditor", async () => {
  const { Effect } = await import("effect");

  return {
    storyClientEditor: () =>
      Effect.succeed({ schemaFingerprint: "fingerprint", editorGuards: ["hiddenAnchors@1"] }),
  };
});

vi.mock("$lib/effect", async () => {
  const { Context, Effect, Layer, ManagedRuntime } = await import("effect");
  const { createEffectQueryFromManagedRuntime } = await import("effect-query");

  const StoriesCollabRPCClient = Context.GenericTag<{
    readonly StoryViewSnapshot: (payload: {
      readonly storyId: string;
    }) => import("effect").Effect.Effect<{
      readonly doc: unknown;
      readonly room: null;
      readonly token: null;
    }>;
  }>("StoriesCollabRPCClient");
  const runtime = ManagedRuntime.make(
    Layer.succeed(StoriesCollabRPCClient, {
      StoryViewSnapshot: (payload) =>
        Effect.sync(() => {
          calls.snapshots.push(payload);

          return { doc: { type: "doc", content: [] }, room: null, token: null };
        }),
    }),
  );

  return { StoriesCollabRPCClient, eq: createEffectQueryFromManagedRuntime(runtime) };
});

const TARGET = { memberId: "member-a", storyId: "story-a" };

describe("prefetchStoryProjection", () => {
  beforeEach(() => {
    calls.snapshots.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-24T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks once when hover intent lands twice", async () => {
    const queryClient = new QueryClient();

    await Promise.all([
      prefetchStoryProjection({ queryClient, ...TARGET }),
      prefetchStoryProjection({ queryClient, ...TARGET }),
    ]);

    expect(calls.snapshots).toHaveLength(1);
  });

  it("serves the warm projection inside the TTL and asks again after it", async () => {
    const queryClient = new QueryClient();
    const ttl = Duration.toMillis(STORY_PROJECTION_TTL);

    await prefetchStoryProjection({ queryClient, ...TARGET });
    vi.setSystemTime(Date.now() + ttl - 1000);
    await prefetchStoryProjection({ queryClient, ...TARGET });

    expect(calls.snapshots).toHaveLength(1);

    vi.setSystemTime(Date.now() + 2000);
    await prefetchStoryProjection({ queryClient, ...TARGET });

    expect(calls.snapshots).toHaveLength(2);
  });

  it("keeps each member's projection apart", async () => {
    const queryClient = new QueryClient();

    await prefetchStoryProjection({ queryClient, ...TARGET });
    await prefetchStoryProjection({ queryClient, ...TARGET, memberId: "member-b" });

    expect(calls.snapshots).toHaveLength(2);
  });

  it("never saves a projection into the persisted query cache", async () => {
    const queryClient = new QueryClient();

    await prefetchStoryProjection({ queryClient, ...TARGET });

    expect(dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery }).queries).toEqual(
      [],
    );
  });
});
