import type { GuestCallState } from "$lib/components/calls/guest/types";
import { flushSync } from "svelte";
import { toast } from "svelte-sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_POLL_MS } from "$lib/components/calls/guest/guestSession.svelte";
import { CallApiError } from "$lib/components/calls/room/callApiCodec";
import { GUEST_LINK_REFRESH_MS, GuestRouteController } from "./guestRoute.svelte";

const { mocks, FakeRoom, FakePreview } = vi.hoisted(() => {
  const hoistedMocks = {
    capture: vi.fn(),
    goto: vi.fn(async () => undefined),
    linkInfo: vi.fn(),
    enter: vi.fn(),
    state: vi.fn(),
    connect: vi.fn(),
    previews: [] as { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[],
  };

  class Room {
    phase = $state("idle");
    joinedAtMs = $state<number | null>(null);
    disconnectReason = null;
    deviceError = null;

    connect = vi.fn(
      (options: unknown) =>
        new Promise<void>((resolve) => {
          hoistedMocks.connect(options);
          this.phase = "connected";
          this.joinedAtMs = 1000;
          resolve();
        }),
    );

    disconnect = vi.fn(async () => undefined);
  }

  class Preview {
    choice = {
      mic: false,
      cam: true,
      deviceIds: { audioinput: null, videoinput: "cam-1", audiooutput: null },
    };

    start = vi.fn(async () => undefined);
    stop = vi.fn();
    destroy = vi.fn();

    constructor() {
      hoistedMocks.previews.push(this);
    }
  }

  return { mocks: hoistedMocks, FakeRoom: Room, FakePreview: Preview };
});

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("svelte-sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

vi.mock("$lib/effect", () => ({ APIClient: {}, ReintersectClientRuntime: {} }));

vi.mock("$lib/components/calls/room/callRoom.svelte", () => ({ CallRoom: FakeRoom }));

vi.mock("$lib/components/calls/preview/previewMedia.svelte", () => ({
  PreviewMedia: FakePreview,
}));

vi.mock("$lib/components/calls/room/callApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/calls/room/callApi")>()),
  createGuestCallApi: () => ({
    linkInfo: mocks.linkInfo,
    enter: mocks.enter,
    state: mocks.state,
    join: vi.fn(async () => ({ url: "wss://livekit", token: "token", identity: "guest:p1" })),
    roomApi: vi.fn(),
  }),
}));

const GRACE = {
  identity: "member:grace",
  name: "Grace Hopper",
  kind: "member",
  image: null,
  imageTransformedAt: null,
} as const;

const PRIYA = { name: "Priya", email: "priya@northwind.test" };

const LINK = {
  status: "live",
  scheduledFor: null,
  title: null,
  workspaceName: "Acme",
  present: [],
  memberPath: null,
};

const lobby: GuestCallState = { status: "lobby", scheduledFor: null, presentCount: 0, present: [] };

const joinable: GuestCallState = {
  status: "joinable",
  scheduledFor: null,
  presentCount: 1,
  present: [GRACE],
};

const createController = () => {
  const holder: { controller?: GuestRouteController } = {};
  const cleanup = $effect.root(() => {
    holder.controller = new GuestRouteController({ shareToken: "share", now: () => Date.now() });
  });

  if (holder.controller === undefined) throw new Error("controller was not created");

  return { controller: holder.controller, cleanup };
};

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  mocks.enter.mockResolvedValue({ credential: "p1.secret", participantId: "p1", callId: "call-1" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  mocks.previews.length = 0;
});

describe("GuestRouteController", () => {
  it("sends a signed-in member to the member call page", async () => {
    mocks.linkInfo.mockResolvedValue({
      ...LINK,
      memberPath: "/circles/team/conversation/p/call/c",
    });

    const { controller, cleanup } = createController();

    await controller.load();

    expect(mocks.goto).toHaveBeenCalledWith("/circles/team/conversation/p/call/c", {
      replaceState: true,
    });
    cleanup();
  });

  it("opens the camera at the door and walks from entry through the lobby into the call", async () => {
    mocks.linkInfo.mockResolvedValue(LINK);
    mocks.state.mockResolvedValueOnce(lobby).mockResolvedValueOnce(joinable);

    const { controller, cleanup } = createController();

    await controller.load();
    flushSync();
    expect(controller.view).toEqual({ kind: "doorway", status: "entry" });
    expect(mocks.previews[0]?.start).toHaveBeenCalled();

    await controller.join(PRIYA);
    flushSync();
    expect(mocks.enter).toHaveBeenCalledWith(PRIYA);
    expect(controller.view).toEqual({ kind: "doorway", status: "lobby" });
    expect(controller.waitingSince).not.toBeNull();

    await vi.advanceTimersByTimeAsync(GUEST_POLL_MS);
    flushSync();
    expect(mocks.connect).toHaveBeenCalledWith(
      expect.objectContaining({ url: "wss://livekit", mic: false, cam: true }),
    );
    expect(controller.view).toEqual({ kind: "call" });
    expect(controller.present).toEqual([GRACE]);
    expect(mocks.capture).toHaveBeenCalledWith("call_lobby_waited", {
      call_id: "call-1",
      wait_seconds: 3,
      outcome: "joined",
    });
    expect(mocks.capture).toHaveBeenCalledWith(
      "call_join_requested",
      expect.objectContaining({ source: "guest_link", participant_kind: "guest" }),
    );
    expect(controller.meta).toEqual({
      circleEmoji: "",
      circleName: "",
      conversationTitle: "Meeting with Acme",
    });
    expect(
      mocks.capture.mock.calls.find(([event]) => event === "call_join_requested")?.[1],
    ).not.toHaveProperty("target_circle_id");
    cleanup();
  });

  it("shows who is in before the guest enters and refreshes it at the door", async () => {
    mocks.linkInfo.mockResolvedValueOnce(LINK).mockResolvedValueOnce({ ...LINK, present: [GRACE] });

    const { controller, cleanup } = createController();

    await controller.load();
    expect(controller.presentCount).toBe(0);

    await vi.advanceTimersByTimeAsync(GUEST_LINK_REFRESH_MS);
    flushSync();
    expect(controller.present).toEqual([GRACE]);
    expect(controller.presentCount).toBe(1);
    cleanup();
  });

  it("shows the ended doorway for a closed call link without opening the camera", async () => {
    mocks.linkInfo.mockResolvedValue({ ...LINK, status: "ended" });

    const { controller, cleanup } = createController();

    await controller.load();

    expect(controller.view).toEqual({ kind: "doorway", status: "ended" });
    expect(controller.guest).toBeNull();
    expect(mocks.previews[0]?.start).not.toHaveBeenCalled();
    cleanup();
  });

  it("shows the dead link page when the server refuses the link as ended", async () => {
    mocks.linkInfo.mockRejectedValue(
      new CallApiError({ failure: { kind: "linkInvalid", reason: "ended" } }),
    );

    const { controller, cleanup } = createController();

    await controller.load();

    expect(controller.view).toEqual({ kind: "invalid", reason: "ended" });
    expect(controller.guest).toBeNull();
    expect(mocks.previews[0]?.start).not.toHaveBeenCalled();
    cleanup();
  });

  it("leaves the lobby back to the entry with the camera still live", async () => {
    mocks.linkInfo.mockResolvedValue(LINK);
    mocks.state.mockResolvedValue(lobby);

    const { controller, cleanup } = createController();

    await controller.load();
    await controller.join(PRIYA);
    flushSync();
    expect(controller.view).toEqual({ kind: "doorway", status: "lobby" });

    controller.leaveLobby();
    flushSync();
    expect(controller.view).toEqual({ kind: "doorway", status: "entry" });
    expect(controller.details).toEqual(PRIYA);
    expect(controller.waitingSince).toBeNull();
    expect(mocks.previews[0]?.stop).not.toHaveBeenCalled();
    cleanup();
  });

  it("says at the door that the join failed and fetches a fresh pass when the guest tries again", async () => {
    mocks.linkInfo.mockResolvedValue(LINK);
    mocks.state.mockResolvedValue(joinable);
    mocks.connect.mockImplementationOnce(() => {
      throw new Error("refused");
    });

    const { controller, cleanup } = createController();

    await controller.load();
    await controller.join(PRIYA);
    await vi.waitFor(() => expect(controller.joinFailed).toBe(true));
    flushSync();

    expect(controller.view).toEqual({ kind: "doorway", status: "ready" });
    expect(toast.error).not.toHaveBeenCalled();

    const retry = controller.join(PRIYA);
    flushSync();

    expect(controller.joinFailed).toBe(false);
    expect(controller.view).toEqual({ kind: "doorway", status: "joining" });

    await retry;
    await vi.waitFor(() => expect(controller.view).toEqual({ kind: "call" }));
    expect(mocks.state).toHaveBeenCalledTimes(2);
    expect(mocks.connect).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("shows the ended doorway when leaving outside a live call", async () => {
    mocks.linkInfo.mockResolvedValue(LINK);

    const { controller, cleanup } = createController();

    await controller.load();
    await controller.leaveCall();
    flushSync();

    expect(controller.view).toEqual({ kind: "doorway", status: "ended" });
    cleanup();
  });
});
