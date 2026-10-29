import type { CollabHarnessProps, RoomProbe } from "#__test__/types.ts";
import { flushSync, mount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createFakeWebSockets } from "#__test__/fakeWebSocket.ts";
import { mountCollab, unmountAll } from "#__test__/mountCollab.ts";
import {
  awarenessMessage,
  statelessMessage,
  syncAppliedMessage,
  syncStepTwoMessage,
} from "#__test__/protocol.ts";
import {
  useAwareness,
  useConnectionStatus,
  useHocuspocusEvent,
  useHocuspocusProvider,
  useSyncStatus,
} from "#accessors.svelte.ts";

const SERVER_URL = "ws://collab.test";
const ROOM = "story-a";

afterEach(async () => {
  await unmountAll();
});

const setup = (room: Omit<CollabHarnessProps["rooms"][number], "name" | "onProbe"> = {}) => {
  const sockets = createFakeWebSockets();
  const probes: Array<RoomProbe> = [];
  const props = $state<CollabHarnessProps>({
    rooms: [{ ...room, name: ROOM, onProbe: (mounted) => probes.push(mounted) }],
    socket: { options: { WebSocketPolyfill: sockets.WebSocketPolyfill }, url: SERVER_URL },
  });

  mountCollab(props);

  const [probe] = probes;
  const [socket] = sockets.instances;

  if (!(probe && socket)) throw new Error("The room probe did not mount.");

  return { probe, props, socket };
};

describe("room accessors", () => {
  it("follow the socket connection status", () => {
    const { probe, socket } = setup();

    expect(probe.connection.current).toBe("connecting");

    socket.open();
    expect(probe.connection.current).toBe("connected");

    socket.drop();
    expect(probe.connection.current).toBe("disconnected");
  });

  it("report syncing until the server confirms every local change", async () => {
    const { probe, socket } = setup();
    const provider = probe.provider.current;

    expect(probe.sync.current).toBe("syncing");

    socket.open();
    await vi.waitFor(() => expect(provider.unsyncedChanges).toBe(1));
    socket.receive(syncStepTwoMessage(ROOM, Y.encodeStateAsUpdate(new Y.Doc())));
    expect(probe.sync.current).toBe("syncing");

    socket.receive(syncAppliedMessage(ROOM));
    expect(probe.sync.current).toBe("synced");

    provider.document.getText("body").insert(0, "hello");
    expect(probe.sync.current).toBe("syncing");

    socket.receive(syncAppliedMessage(ROOM));
    expect(probe.sync.current).toBe("synced");

    socket.drop();
    expect(probe.sync.current).toBe("syncing");
  });

  it("list remote awareness states as they arrive", () => {
    const { probe, socket } = setup();
    const { clientID } = probe.provider.current.document;

    expect(probe.awareness.current).toEqual([{ clientId: clientID }]);

    socket.open();
    socket.receive(
      awarenessMessage(ROOM, [{ clientId: 4242, clock: 1, state: { user: { name: "Ada" } } }]),
    );

    expect(probe.awareness.current).toHaveLength(2);
    expect(probe.awareness.current).toContainEqual({ clientId: 4242, user: { name: "Ada" } });
  });

  it("swap event handlers and follow provider changes without leaking listeners", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { probe, props, socket } = setup({ onEvent: first });
    const provider = probe.provider.current;
    const listeners = provider.callbacks.stateless.length;

    socket.open();
    socket.receive(statelessMessage(ROOM, "one"));
    props.rooms[0].onEvent = second;
    flushSync();
    socket.receive(statelessMessage(ROOM, "two"));

    expect(first).toHaveBeenCalledExactlyOnceWith("one");
    expect(second).toHaveBeenCalledExactlyOnceWith("two");
    expect(provider.callbacks.stateless).toHaveLength(listeners);

    props.rooms[0].name = "story-b";
    flushSync();
    socket.receive(statelessMessage("story-b", "three"));

    expect(provider.callbacks).toEqual({});
    expect(probe.provider.current.callbacks.stateless).toHaveLength(listeners);
    expect(second).toHaveBeenLastCalledWith("three");
  });

  it("unsubscribe an event handler when its component is destroyed", () => {
    const onEvent = vi.fn();
    const { probe, props, socket } = setup({ onEvent });
    const provider = probe.provider.current;
    const listeners = provider.callbacks.stateless.length;

    props.rooms[0].onEvent = undefined;
    flushSync();
    socket.receive(statelessMessage(ROOM, "after"));

    expect(probe.provider.current).toBe(provider);
    expect(provider.callbacks.stateless).toHaveLength(listeners - 1);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["useHocuspocusProvider", () => useHocuspocusProvider()],
    ["useConnectionStatus", () => useConnectionStatus()],
    ["useSyncStatus", () => useSyncStatus()],
    ["useAwareness", () => useAwareness()],
    ["useHocuspocusEvent", () => useHocuspocusEvent("synced", () => undefined)],
  ])("%s throws outside a room", (_name, accessor) => {
    const target = document.body.appendChild(document.createElement("div"));

    expect(() =>
      mount(
        () => {
          accessor();
          return {};
        },
        { target },
      ),
    ).toThrow("Hocuspocus accessors must be called inside a HocuspocusRoom.");

    target.remove();
  });
});
