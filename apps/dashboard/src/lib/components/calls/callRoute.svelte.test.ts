import type {
  CallDisconnectReason,
  CallPhase,
  CallRoomEvent,
} from "$lib/components/calls/room/types";
import type { CallEntryState } from "./callRecord";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CallApiError } from "$lib/components/calls/room/callApiCodec";
import { type CallRouteApi, CallRouteController } from "./callRoute.svelte";

const { mocks, FakeRoom, FakePreview } = vi.hoisted(() => {
  const hoistedMocks = {
    capture: vi.fn(),
    goto: vi.fn(async () => undefined),
    join: vi.fn(),
    end: vi.fn(async () => undefined),
    toast: Object.assign(vi.fn(), { error: vi.fn() }),
    connectGate: null as Promise<void> | null,
    rooms: [] as {
      roomDevice: boolean | undefined;
      connect: () => Promise<void>;
      disconnect: (reason: CallDisconnectReason) => Promise<void>;
      participants: readonly { kind: string; isLocal: boolean }[];
    }[],
  };

  class Room {
    readonly #onEvent: (event: CallRoomEvent) => void;
    readonly roomDevice: boolean | undefined;
    phase = $state<CallPhase>("idle");
    joinedAtMs = $state<number | null>(null);
    disconnectReason = $state<CallDisconnectReason | null>(null);
    participants = $state.raw<readonly { kind: string; isLocal: boolean }[]>([
      { kind: "member", isLocal: true },
      { kind: "guest", isLocal: false },
    ]);
    deviceError = null;

    constructor(options: { onEvent: (event: CallRoomEvent) => void; roomDevice?: boolean }) {
      this.#onEvent = options.onEvent;
      this.roomDevice = options.roomDevice;
      hoistedMocks.rooms.push(this);
    }

    connect = vi.fn(async () => {
      this.phase = "connecting";
      await hoistedMocks.connectGate;
      this.phase = "connected";
      this.joinedAtMs = 1000;
      this.#onEvent({ type: "joined", participantCount: 1 });
    });

    disconnect = vi.fn((reason: CallDisconnectReason) => {
      this.phase = reason === "ended" ? "ended" : "disconnected";
      this.disconnectReason = reason;
      this.#onEvent({ type: "left", reason, durationMs: 65_000 });

      return Promise.resolve();
    });

    rejoin = vi.fn();
  }

  class Preview {
    choice = {
      mic: true,
      cam: false,
      deviceIds: { audioinput: "mic-1", videoinput: null, audiooutput: null },
    };

    start = vi.fn(async () => undefined);
    destroy = vi.fn();
  }

  return { mocks: hoistedMocks, FakeRoom: Room, FakePreview: Preview };
});

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("svelte-sonner", () => ({ toast: mocks.toast }));

vi.mock("$lib/effect", () => ({ APIClient: {}, ReintersectClientRuntime: {} }));

vi.mock("$lib/components/calls/room/callRoom.svelte", () => ({ CallRoom: FakeRoom }));

vi.mock("$lib/components/calls/preview/previewMedia.svelte", () => ({
  PreviewMedia: FakePreview,
}));

vi.mock("$lib/components/calls/room/callApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/calls/room/callApi")>()),
  createMemberCallApi: () => ({
    join: mocks.join,
    end: mocks.end,
    connected: vi.fn(),
    sendChat: vi.fn(),
    loadChatHistory: vi.fn(async () => []),
  }),
}));

const CREDENTIALS = {
  url: "wss://livekit",
  token: "token",
  identity: "member:m1",
  participantId: "p1",
  roomName: "room",
  roomDevice: false,
};

interface ControllerOverrides {
  readonly entry?: CallEntryState;
  readonly enterable?: () => boolean;
  readonly api?: CallRouteApi;
}

const createController = ({ entry, enterable = () => true, api }: ControllerOverrides = {}) => {
  const holder: { controller?: CallRouteController } = {};
  const cleanup = $effect.root(() => {
    holder.controller = new CallRouteController({
      teamSlug: "team",
      postId: "post-1",
      callId: "call-1",
      entry,
      call: () => ({
        teamId: "team-1",
        scheduledFor: null,
        startedAt: null,
        timelineOriginMs: null,
      }),
      profiles: () => new Map(),
      enterable,
      ...(api === undefined ? {} : { api, participantKind: "external" as const }),
    });
  });

  if (holder.controller === undefined) throw new Error("controller was not created");

  return { controller: holder.controller, cleanup };
};

afterEach(() => {
  mocks.rooms.length = 0;
  mocks.connectGate = null;
  vi.clearAllMocks();
});

describe("CallRouteController", () => {
  it("joins immediately with the saved devices when the preview is skipped", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController({
      entry: { skipPreview: true, source: "actions_bar" },
    });

    await vi.waitFor(() => expect(controller.phase).toBe("in_call"));

    expect(mocks.rooms[0]?.connect).toHaveBeenCalledWith(
      expect.objectContaining({ url: "wss://livekit", mic: true, cam: false }),
    );
    expect(mocks.capture).toHaveBeenCalledWith(
      "call_join_requested",
      expect.objectContaining({
        call_id: "call-1",
        preview_skipped: true,
        mic_enabled: true,
        camera_enabled: false,
        mode: "instant",
        source: "actions_bar",
        participant_kind: "member",
      }),
    );
    cleanup();
  });

  it("starts the preview once the circle is confirmed writable and stops it when that changes", () => {
    const circle = $state({ writable: false });
    const { controller, cleanup } = createController({ enterable: () => circle.writable });
    const { preview } = controller.session;

    flushSync();
    expect(preview.start).not.toHaveBeenCalled();

    circle.writable = true;
    flushSync();
    expect(preview.start).toHaveBeenCalledOnce();
    expect(preview.destroy).not.toHaveBeenCalled();

    circle.writable = false;
    flushSync();
    expect(preview.destroy).toHaveBeenCalledOnce();

    circle.writable = true;
    flushSync();
    expect(preview.start).toHaveBeenCalledOnce();
    cleanup();
  });

  it("never joins a skipped preview while the circle is not confirmed writable", () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController({
      entry: { skipPreview: true, source: "actions_bar" },
      enterable: () => false,
    });

    flushSync();

    expect(mocks.join).not.toHaveBeenCalled();
    expect(controller.session.preview.start).not.toHaveBeenCalled();
    expect(controller.phase).toBe("preview");
    cleanup();
  });

  it("records with the room device when the join says so, even after a reload", async () => {
    mocks.join.mockResolvedValue({ ...CREDENTIALS, roomDevice: true });

    const { controller, cleanup } = createController();

    expect(controller.roomDevice).toBe(false);

    await controller.join(new FakePreview().choice);

    expect(mocks.rooms[0]?.roomDevice).toBe(true);
    expect(controller.roomDevice).toBe(true);
    cleanup();
  });

  it("joins as a laptop when the server turns down a room device request", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController({
      entry: { skipPreview: false, source: "actions_bar", room: true },
    });

    expect(controller.roomDevice).toBe(true);

    await controller.join(new FakePreview().choice);

    expect(mocks.rooms[0]?.roomDevice).toBe(false);
    expect(controller.roomDevice).toBe(false);
    cleanup();
  });

  it("switches to the live call when another call is already running", async () => {
    mocks.join.mockRejectedValue(
      new CallApiError({
        failure: { kind: "anotherCallLive", callId: "call-2", postId: "post-1" },
      }),
    );

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);

    expect(mocks.goto).toHaveBeenCalledWith(
      "/circles/team/conversation/post-1/call/call-2",
      expect.objectContaining({ replaceState: true }),
    );
    expect(controller.phase).toBe("preview");
    cleanup();
  });

  it("records how the member left", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);
    await controller.leaveToConversation();

    expect(controller.phase).toBe("left");
    expect(mocks.capture).toHaveBeenCalledWith("call_left", {
      call_id: "call-1",
      participant_kind: "member",
      duration_seconds: 65,
      left_via: "button",
    });
    expect(mocks.goto).toHaveBeenCalledWith("/circles/team/conversation/post-1");
    cleanup();
  });

  it("ends the call and leaves the room in one step as the last member", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);
    await controller.end();

    expect(mocks.end).toHaveBeenCalledTimes(1);
    expect(mocks.rooms[0]?.disconnect).toHaveBeenCalledWith("ended");
    expect(controller.phase).toBe("ended");
    expect(mocks.capture).toHaveBeenCalledWith(
      "call_left",
      expect.objectContaining({ left_via: "ended_as_last_member" }),
    );

    flushSync();

    expect(mocks.goto).toHaveBeenCalledWith("/circles/team/conversation/post-1", {
      replaceState: true,
    });
    cleanup();
  });

  it("leaves the room view when someone else ends the call", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);
    await mocks.rooms[0]?.disconnect("ended");
    flushSync();

    expect(controller.phase).toBe("ended");
    expect(mocks.goto).toHaveBeenCalledWith("/circles/team/conversation/post-1", {
      replaceState: true,
    });
    cleanup();
  });

  it("stays on the room view when the connection drops", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);
    await mocks.rooms[0]?.disconnect("connection_lost");
    flushSync();

    expect(controller.phase).toBe("disconnected");
    expect(mocks.goto).not.toHaveBeenCalled();
    cleanup();
  });

  it("records a manager ending the call while another member is in as a host end", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);

    const [room] = mocks.rooms;

    if (room) room.participants = [...room.participants, { kind: "member", isLocal: false }];

    await controller.end();

    expect(controller.phase).toBe("ended");
    expect(mocks.capture).toHaveBeenCalledWith(
      "call_left",
      expect.objectContaining({ left_via: "ended_by_host" }),
    );
    cleanup();
  });

  it("stays in the call and says so when ending fails", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);
    mocks.end.mockRejectedValueOnce(new Error("forbidden"));

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);
    await controller.end();

    expect(mocks.rooms[0]?.disconnect).not.toHaveBeenCalled();
    expect(controller.phase).toBe("in_call");
    expect(mocks.toast.error).toHaveBeenCalledWith("Couldn't end the meeting. Try again.");
    cleanup();
  });

  it("records a join without entry state as direct", async () => {
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);

    expect(mocks.capture).toHaveBeenCalledWith(
      "call_join_requested",
      expect.objectContaining({ source: "direct", preview_skipped: false }),
    );
    cleanup();
  });

  it("never connects when the page is left while credentials load", async () => {
    const credentials = Promise.withResolvers<typeof CREDENTIALS>();
    mocks.join.mockReturnValue(credentials.promise);

    const { controller, cleanup } = createController();
    const joining = controller.join(new FakePreview().choice);

    controller.destroy();
    credentials.resolve(CREDENTIALS);
    await joining;

    expect(mocks.rooms).toHaveLength(0);
    expect(mocks.toast.error).not.toHaveBeenCalled();
    cleanup();
  });

  it("disconnects a room that finished connecting after the page was left", async () => {
    const gate = Promise.withResolvers<void>();
    mocks.connectGate = gate.promise;
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();
    const joining = controller.join(new FakePreview().choice);

    await vi.waitFor(() => expect(mocks.rooms).toHaveLength(1));
    controller.destroy();
    gate.resolve();
    await joining;

    expect(mocks.rooms[0]?.disconnect).toHaveBeenCalled();
    expect(controller.session.room).toBeNull();
    expect(mocks.toast.error).not.toHaveBeenCalled();
    cleanup();
  });

  it("returns to the preview when connecting throws", async () => {
    mocks.connectGate = Promise.reject(new Error("import failed"));
    mocks.connectGate.catch(() => undefined);
    mocks.join.mockResolvedValue(CREDENTIALS);

    const { controller, cleanup } = createController();

    await controller.join(new FakePreview().choice);

    expect(controller.phase).toBe("preview");
    expect(controller.session.room).toBeNull();
    expect(controller.joinFailed).toBe(true);
    expect(mocks.toast.error).not.toHaveBeenCalled();
    cleanup();
  });

  it("joins a connected call through its own API and records it as external", async () => {
    const connectedJoin = vi.fn(async () => ({ ...CREDENTIALS, identity: "external:actor-1" }));
    const api = {
      join: connectedJoin,
      end: vi.fn(async () => undefined),
      connected: vi.fn(async () => undefined),
      sendChat: vi.fn(),
      reactChat: vi.fn(),
      loadChatHistory: vi.fn(async () => []),
      loadLive: vi.fn(async () => null),
      nudge: vi.fn(async () => "failed" as const),
    } satisfies CallRouteApi;

    const { controller, cleanup } = createController({
      api,
      entry: { skipPreview: false, source: "connected_card" },
    });

    await controller.join(new FakePreview().choice);

    expect(connectedJoin).toHaveBeenCalledOnce();
    expect(mocks.join).not.toHaveBeenCalled();
    expect(mocks.capture).toHaveBeenCalledWith(
      "call_join_requested",
      expect.objectContaining({ source: "connected_card", participant_kind: "external" }),
    );
    cleanup();
  });

  it("says a read-only copy can't join and reports no failure", async () => {
    const api = {
      join: vi.fn(() => Promise.reject(new CallApiError({ failure: { kind: "readOnly" } }))),
      end: vi.fn(async () => undefined),
      connected: vi.fn(async () => undefined),
      sendChat: vi.fn(),
      reactChat: vi.fn(),
      loadChatHistory: vi.fn(async () => []),
      loadLive: vi.fn(async () => null),
      nudge: vi.fn(async () => "failed" as const),
    } satisfies CallRouteApi;

    const { controller, cleanup } = createController({ api });

    await controller.join(new FakePreview().choice);

    expect(mocks.toast).toHaveBeenCalledWith(
      "This meeting isn't shared here anymore, so you can't join it.",
    );
    expect(mocks.capture).not.toHaveBeenCalledWith("call_join_failed", expect.anything());
    expect(controller.joinFailed).toBe(false);
    cleanup();
  });
});
