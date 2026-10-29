import type { CollabHarnessProps, RoomProbe } from "#__test__/types.ts";
import { HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createFakeWebSockets } from "#__test__/fakeWebSocket.ts";
import { mountCollab, unmountAll } from "#__test__/mountCollab.ts";
import { statelessMessage } from "#__test__/protocol.ts";

const SERVER_URL = "ws://collab.test";

afterEach(async () => {
  await unmountAll();
});

const setup = (room: Omit<CollabHarnessProps["rooms"][number], "onProbe">) => {
  const sockets = createFakeWebSockets();
  const probes: Array<RoomProbe> = [];
  const props = $state<CollabHarnessProps>({
    rooms: [{ ...room, onProbe: (mounted) => probes.push(mounted) }],
    socket: { options: { WebSocketPolyfill: sockets.WebSocketPolyfill }, url: SERVER_URL },
  });
  const dispose = mountCollab(props);
  const [probe] = probes;

  if (!probe) throw new Error("The room probe did not mount.");

  return { dispose, probe, props, sockets };
};

describe("HocuspocusRoom", () => {
  it("swaps to a fresh provider and document on the same socket when the name changes", () => {
    const { probe, props, sockets } = setup({ name: "story-a" });
    const previous = probe.provider.current;
    const destroyed = vi.fn();

    previous.on("destroy", destroyed);
    props.rooms[0].name = "story-b";
    flushSync();

    const next = probe.provider.current;

    expect(destroyed).toHaveBeenCalledOnce();
    expect(next).not.toBe(previous);
    expect(next.configuration.name).toBe("story-b");
    expect(next.document).not.toBe(previous.document);
    expect(next.isAttached).toBe(true);
    expect(next.configuration.websocketProvider).toBe(previous.configuration.websocketProvider);
    expect([...next.configuration.websocketProvider.configuration.providerMap.keys()]).toEqual([
      "story-b",
    ]);
    expect(sockets.instances).toHaveLength(1);
  });

  it("keeps a passed document across name changes", () => {
    const doc = new Y.Doc();
    const { probe, props } = setup({ document: doc, name: "story-a" });

    expect(probe.provider.current.document).toBe(doc);

    props.rooms[0].name = "story-b";
    flushSync();

    expect(probe.provider.current.configuration.name).toBe("story-b");
    expect(probe.provider.current.document).toBe(doc);
  });

  it("reads the token lazily and keeps the provider when the token function changes", async () => {
    const firstToken = vi.fn(() => "first");
    const { probe, props, sockets } = setup({ name: "story-a", token: firstToken });

    expect(firstToken).not.toHaveBeenCalled();

    sockets.instances[0]?.open();
    await vi.waitFor(() => expect(firstToken).toHaveBeenCalledOnce());

    const provider = probe.provider.current;
    const secondToken = vi.fn(() => Promise.resolve("second"));

    props.rooms[0].token = secondToken;
    flushSync();

    expect(probe.provider.current).toBe(provider);
    expect(secondToken).not.toHaveBeenCalled();
    await expect(provider.getToken()).resolves.toBe("second");
    expect(firstToken).toHaveBeenCalledOnce();
  });

  it("recreates the provider on a swapped socket", async () => {
    const sockets = createFakeWebSockets();
    const first = new HocuspocusProviderWebsocket({
      url: SERVER_URL,
      WebSocketPolyfill: sockets.WebSocketPolyfill,
    });
    const second = new HocuspocusProviderWebsocket({
      url: SERVER_URL,
      WebSocketPolyfill: sockets.WebSocketPolyfill,
    });
    const probes: Array<RoomProbe> = [];
    const props = $state<CollabHarnessProps>({
      rooms: [{ name: "story-a", onProbe: (mounted) => probes.push(mounted) }],
      socket: { websocketProvider: first },
    });
    const dispose = mountCollab(props);
    const previous = probes[0]?.provider.current;

    props.socket = { websocketProvider: second };
    flushSync();

    expect(probes[0]?.provider.current).not.toBe(previous);
    expect(probes[0]?.provider.current.configuration.websocketProvider).toBe(second);
    expect(first.configuration.providerMap.size).toBe(0);
    expect([...second.configuration.providerMap.keys()]).toEqual(["story-a"]);

    await dispose();
    first.destroy();
    second.destroy();
  });

  it("calls the latest onStateless without recreating the provider", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { probe, props, sockets } = setup({ name: "story-a", onStateless: first });
    const provider = probe.provider.current;

    sockets.instances[0]?.open();
    sockets.instances[0]?.receive(statelessMessage("story-a", "ping"));
    props.rooms[0].onStateless = second;
    flushSync();
    sockets.instances[0]?.receive(statelessMessage("story-a", "pong"));

    expect(first).toHaveBeenCalledExactlyOnceWith({ payload: "ping" });
    expect(second).toHaveBeenCalledExactlyOnceWith({ payload: "pong" });
    expect(probe.provider.current).toBe(provider);
  });
});
