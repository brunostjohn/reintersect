import type { RoomProbe } from "#__test__/types.ts";
import { HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { createRawSnippet, mount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeWebSockets } from "#__test__/fakeWebSocket.ts";
import { mountCollab, unmountAll } from "#__test__/mountCollab.ts";
import HocuspocusRoom from "#HocuspocusRoom.svelte";

const SERVER_URL = "ws://collab.test";

afterEach(async () => {
  await unmountAll();
});

describe("HocuspocusSocket", () => {
  it("shares one WebSocket between sibling rooms", () => {
    const sockets = createFakeWebSockets();
    const probes: Array<RoomProbe> = [];

    mountCollab({
      rooms: [
        { name: "story-a", onProbe: (mounted) => probes.push(mounted) },
        { name: "story-b", onProbe: (mounted) => probes.push(mounted) },
      ],
      socket: { options: { WebSocketPolyfill: sockets.WebSocketPolyfill }, url: SERVER_URL },
    });

    const [first, second] = probes;

    expect(sockets.instances).toHaveLength(1);
    expect(sockets.instances[0]?.url).toBe(SERVER_URL);
    expect(first?.provider.current.configuration.websocketProvider).toBe(
      second?.provider.current.configuration.websocketProvider,
    );
    expect(first?.provider.current.isAttached).toBe(true);
    expect(second?.provider.current.isAttached).toBe(true);
  });

  it("destroys the socket it created on unmount", async () => {
    const sockets = createFakeWebSockets();
    const probes: Array<RoomProbe> = [];
    const dispose = mountCollab({
      rooms: [{ name: "story-a", onProbe: (mounted) => probes.push(mounted) }],
      socket: { options: { WebSocketPolyfill: sockets.WebSocketPolyfill }, url: SERVER_URL },
    });
    const [probe] = probes;

    if (!probe) throw new Error("The room probe did not mount.");

    const destroy = vi.spyOn(probe.provider.current.configuration.websocketProvider, "destroy");

    await dispose();

    expect(destroy).toHaveBeenCalledOnce();
    expect(sockets.instances[0]?.readyState).toBe(3);
  });

  it("leaves a supplied socket running on unmount", async () => {
    const sockets = createFakeWebSockets();
    const supplied = new HocuspocusProviderWebsocket({
      url: SERVER_URL,
      WebSocketPolyfill: sockets.WebSocketPolyfill,
    });
    const destroy = vi.spyOn(supplied, "destroy");
    const probes: Array<RoomProbe> = [];
    const dispose = mountCollab({
      rooms: [{ name: "story-a", onProbe: (mounted) => probes.push(mounted) }],
      socket: { websocketProvider: supplied },
    });

    expect(probes[0]?.provider.current.configuration.websocketProvider).toBe(supplied);

    await dispose();

    expect(destroy).not.toHaveBeenCalled();
    expect(supplied.configuration.providerMap.size).toBe(0);
    expect(sockets.instances).toHaveLength(1);

    supplied.destroy();
  });

  it("refuses a room rendered outside a socket", () => {
    const target = document.body.appendChild(document.createElement("div"));

    expect(() =>
      mount(HocuspocusRoom, {
        props: {
          children: createRawSnippet<[]>(() => ({ render: () => "<span></span>" })),
          name: "x",
        },
        target,
      }),
    ).toThrow("HocuspocusRoom must be rendered inside a HocuspocusSocket.");

    target.remove();
  });
});
