import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StoryProjectionHarness from "./StoryProjectionHarness.test.svelte";

const rpc = vi.hoisted(() => ({ snapshots: 0, exists: false }));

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

  class StoryNotFoundError {
    readonly _tag = "StoryNotFoundError";
  }

  const StoriesCollabRPCClient = Context.GenericTag<{
    readonly StoryViewSnapshot: () => import("effect").Effect.Effect<unknown, StoryNotFoundError>;
  }>("StoriesCollabRPCClient");
  const runtime = ManagedRuntime.make(
    Layer.succeed(StoriesCollabRPCClient, {
      StoryViewSnapshot: () =>
        Effect.suspend(() => {
          rpc.snapshots += 1;

          return rpc.exists
            ? Effect.succeed({ doc: { type: "doc", content: [] }, room: null, token: null })
            : Effect.fail(new StoryNotFoundError());
        }),
    }),
  );

  return { StoriesCollabRPCClient, eq: createEffectQueryFromManagedRuntime(runtime) };
});

const statusOf = (container: HTMLElement) =>
  container.querySelector("[data-projection-status]")?.getAttribute("data-projection-status");

afterEach(() => {
  cleanup();
  rpc.snapshots = 0;
  rpc.exists = false;
});

describe("useStoryProjection", () => {
  it("asks again when the story's row arrives after the projection said not found", async () => {
    const { container, rerender } = render(StoryProjectionHarness, { known: false });

    await vi.waitFor(() => expect(statusOf(container)).toBe("unavailable"));
    expect(rpc.snapshots).toBe(1);

    rpc.exists = true;
    await rerender({ known: true });

    await vi.waitFor(() => expect(statusOf(container)).toBe("ready"));
    expect(rpc.snapshots).toBe(2);
  });

  it("asks once for a story that stays missing", async () => {
    const { container, rerender } = render(StoryProjectionHarness, { known: false });

    await vi.waitFor(() => expect(statusOf(container)).toBe("unavailable"));
    await rerender({ known: true });
    await vi.waitFor(() => expect(rpc.snapshots).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(rpc.snapshots).toBe(2);
    expect(statusOf(container)).toBe("unavailable");
  });
});
