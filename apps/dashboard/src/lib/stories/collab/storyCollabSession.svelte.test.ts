import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { StoryViewSnapshot } from "@reintersect/backend/client";
import type { Editor, JSONContent } from "@tiptap/core";
import type { StoryProjectionHandle } from "./storyCollabSession.svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoryCollabSession } from "./storyCollabSession.svelte";
import { StoryCollabState } from "./storyCollabState";
import { storyJsonContent } from "./storySnapshot";

const ROOM_A = "story/story-1/v/sigA@1";
const ROOM_B = "story/story-1/v/sigB@1";

const rpc = vi.hoisted(() => ({
  snapshot: "fresh" as "fresh" | "missing" | "pending",
  ticket: "otherRoom" as "otherRoom" | "outdated",
  snapshots: 0,
}));

vi.mock("$lib/constants", () => ({ API_URL: "http://localhost:3000" }));

vi.mock("$lib/stories/collab/storyClientEditor", async () => {
  const { Effect } = await import("effect");

  return {
    storyClientEditor: () =>
      Effect.succeed({ schemaFingerprint: "fingerprint", editorGuards: ["hiddenAnchors@1"] }),
  };
});

vi.mock("$lib/stories/collab/storyRoomMessage", async () => {
  const { Option } = await import("effect");

  return {
    storyRoomReason: (payload: string) => Option.some(JSON.parse(payload).reason),
  };
});

vi.mock("$lib/effect", async () => {
  const { Context, Effect, Layer, ManagedRuntime } = await import("effect");

  const StoriesCollabRPCClient = Context.GenericTag<{
    readonly StoryViewSnapshot: () => import("effect").Effect.Effect<
      unknown,
      { readonly _tag: string }
    >;
    readonly StoryCollabTicket: () => import("effect").Effect.Effect<
      unknown,
      { readonly _tag: string }
    >;
  }>("StoriesCollabRPCClient");
  const fresh = {
    doc: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "What you can read now" }] }],
    },
    room: "story/story-1/v/sigB@1",
    token: "token-b",
  };
  const runtime = ManagedRuntime.make(
    Layer.succeed(StoriesCollabRPCClient, {
      StoryViewSnapshot: () =>
        Effect.suspend(() => {
          rpc.snapshots += 1;

          if (rpc.snapshot === "pending") return Effect.never;

          return rpc.snapshot === "fresh"
            ? Effect.succeed(fresh)
            : Effect.fail({ _tag: "StoryNotFoundError" });
        }),
      StoryCollabTicket: () =>
        Effect.suspend(() =>
          rpc.ticket === "otherRoom"
            ? Effect.succeed({ room: "story/story-1/v/sigA@2", token: "token-a2", expiresAt: 1 })
            : Effect.fail({ _tag: "StoryClientOutdatedError" }),
        ),
    }),
  );

  return { StoriesCollabRPCClient, ReintersectClientRuntime: runtime };
});

const OLD_VIEW: JSONContent = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Text you can't read anymore" }] },
  ],
};

const roomMessage = (reason: string) => JSON.stringify({ type: "story.room", reason });

const cleanups = new Set<() => void>();

const projectionHandle = () => ({
  reload: vi.fn<StoryProjectionHandle["reload"]>(),
  write: vi.fn<(snapshot: StoryViewSnapshot) => void>(),
});

const liveSession = () => {
  const projection = projectionHandle();
  const editor = {
    getJSON: () => OLD_VIEW,
    setEditable: vi.fn<(editable: boolean, emitUpdate?: boolean) => void>(),
  };
  const holder: { current: StoryCollabSession | null } = { current: null };
  const cleanup = $effect.root(() => {
    holder.current = new StoryCollabSession({
      storyId: "story-1",
      snapshotRoom: () => ROOM_A,
      projection,
    });
  });

  cleanups.add(cleanup);
  flushSync();

  const session = holder.current;
  if (session === null) throw new Error("session was not created");

  session.attachEditor(editor as unknown as Editor);
  session.bindRoom({
    provider: { hasUnsyncedChanges: false } as unknown as HocuspocusProvider,
    awareness: [],
  });
  session.synced();
  flushSync();

  return { session, editor, projection };
};

beforeEach(() => {
  rpc.snapshot = "fresh";
  rpc.ticket = "otherRoom";
  rpc.snapshots = 0;
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
});

describe("StoryCollabSession", () => {
  it.each([
    [
      "the reader's access moves",
      (session: StoryCollabSession): void => session.receive(roomMessage("moved")),
      false,
    ],
    [
      "the owner's epoch changes",
      (session: StoryCollabSession): void => session.receive(roomMessage("epoch")),
      false,
    ],
    [
      "the room refuses a rebind",
      (session: StoryCollabSession): void => session.authFailed(),
      true,
    ],
    [
      "a reconnect ticket names another room",
      (session: StoryCollabSession): void => void session.token(),
      false,
    ],
  ] as const)(
    "goes read-only and paints a fresh snapshot, never the old room, when %s",
    async (_label, change, retried) => {
      const { session, editor, projection } = liveSession();

      expect(session.state).toEqual(StoryCollabState.Live({ room: ROOM_A }));

      change(session);
      flushSync();

      await vi.waitFor(() =>
        expect(session.state).toEqual(StoryCollabState.Joining({ room: ROOM_B, retried })),
      );

      const [snapshot] = projection.write.mock.calls[0] ?? [];

      expect(editor.setEditable).toHaveBeenCalledWith(false, false);
      expect(rpc.snapshots).toBe(1);
      expect(snapshot?.room).toBe(ROOM_B);
      expect(session.paint).toEqual(snapshot === undefined ? null : storyJsonContent(snapshot.doc));
      expect(session.paint).not.toEqual(OLD_VIEW);
      expect(session.mountKey).toBe(`${ROOM_B}#1`);
    },
  );

  it("stays live and read-only on the old room while the fresh snapshot loads", () => {
    rpc.snapshot = "pending";

    const { session, editor } = liveSession();

    session.receive(roomMessage("moved"));
    flushSync();

    expect(session.state).toEqual(StoryCollabState.Refreshing({ room: ROOM_A, retried: false }));
    expect(session.live).toBe(true);
    expect(session.room).toBe(ROOM_A);
    expect(editor.setEditable).toHaveBeenCalledWith(false, false);
  });

  it("blanks and reloads the projection, never the old view, when the fresh snapshot is refused", async () => {
    rpc.snapshot = "missing";

    const { session, projection } = liveSession();

    session.receive(roomMessage("epoch"));
    flushSync();

    await vi.waitFor(() => expect(session.state).toEqual(StoryCollabState.Reloading()));

    expect(session.paint).toBeNull();
    expect(session.room).toBeNull();
    expect(projection.reload).toHaveBeenCalledTimes(1);
    expect(projection.write).not.toHaveBeenCalled();
  });

  it("keeps the editor's own view when it leaves the room without joining another", async () => {
    rpc.ticket = "outdated";

    const { session } = liveSession();

    await session.token().catch(() => undefined);

    expect(session.state).toEqual(StoryCollabState.Outdated());
    expect(session.paint).toEqual(OLD_VIEW);
    expect(rpc.snapshots).toBe(0);
  });

  it("reloads the projection and blanks the paint on revoke", () => {
    const { session, projection } = liveSession();

    session.receive(roomMessage("revoked"));
    flushSync();

    expect(session.state).toEqual(StoryCollabState.Revoked());
    expect(session.paint).toBeNull();
    expect(projection.reload).toHaveBeenCalledTimes(1);
  });
});
