import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCircleNotificationMute } from "./useCircleNotificationMute.svelte";

interface MuteMember {
  notificationsMutedAt: number | null;
  notificationsMutedUntil: number | null;
}

const zeroMock = vi.hoisted(() => ({
  mutate: vi.fn(),
  setNotificationMute: vi.fn((args: Record<string, unknown>) => args),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { teamMember: { setNotificationMute: zeroMock.setNotificationMute } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: zeroMock.mutate }),
}));

vi.mock("$lib/utils", () => ({ standardErrorHandler: zeroMock.standardErrorHandler }));

const createCircleMute = (initialMember: MuteMember | undefined) => {
  const state = $state<{ member: MuteMember | undefined }>({ member: initialMember });
  const holder: { circleMute?: ReturnType<typeof useCircleNotificationMute> } = {};
  const cleanup = $effect.root(() => {
    holder.circleMute = useCircleNotificationMute(() => ({
      member: state.member,
      teamSlug: "all-hands",
    }));
  });

  flushSync();
  const { circleMute } = holder;
  if (!circleMute) throw new Error("Expected circle mute controller");

  return { circleMute, cleanup, state };
};

describe("useCircleNotificationMute", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 10_000, toFake: ["setTimeout", "clearTimeout", "Date"] });
    zeroMock.mutate.mockReset();
    zeroMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("updates at the exact end of a timed mute", async () => {
    const { circleMute, cleanup } = createCircleMute({
      notificationsMutedAt: Date.now(),
      notificationsMutedUntil: Date.now() + 60_000,
    });

    expect(circleMute.isMuted).toBe(true);

    await vi.advanceTimersByTimeAsync(59_999);
    flushSync();
    expect(circleMute.isMuted).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    flushSync();
    expect(circleMute.isMuted).toBe(false);
    cleanup();
  });

  it("rearms after a previous timed mute expires", async () => {
    const { circleMute, cleanup, state } = createCircleMute({
      notificationsMutedAt: Date.now(),
      notificationsMutedUntil: Date.now() + 1000,
    });

    await vi.advanceTimersByTimeAsync(1000);
    flushSync();
    expect(circleMute.isMuted).toBe(false);

    flushSync(() => {
      state.member = {
        notificationsMutedAt: Date.now(),
        notificationsMutedUntil: Date.now() + 2000,
      };
    });
    expect(circleMute.isMuted).toBe(true);

    await vi.advanceTimersByTimeAsync(2000);
    flushSync();
    expect(circleMute.isMuted).toBe(false);
    cleanup();
  });

  it("keeps an indefinite mute active without an expiry timer", async () => {
    const { circleMute, cleanup } = createCircleMute({
      notificationsMutedAt: Date.now(),
      notificationsMutedUntil: null,
    });

    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000);
    flushSync();

    expect(circleMute.isMuted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    cleanup();
  });

  it("waits out a mute longer than the browser timer limit without spinning", async () => {
    const day = 24 * 60 * 60 * 1000;
    const { circleMute, cleanup } = createCircleMute({
      notificationsMutedAt: Date.now(),
      notificationsMutedUntil: Date.now() + 29 * day,
    });

    await vi.advanceTimersByTimeAsync(25 * day);
    flushSync();
    expect(circleMute.isMuted).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(4 * day);
    flushSync();
    expect(circleMute.isMuted).toBe(false);
    cleanup();
  });

  it("clears an active expiry timer on teardown", () => {
    const { cleanup } = createCircleMute({
      notificationsMutedAt: Date.now(),
      notificationsMutedUntil: Date.now() + 60_000,
    });

    expect(vi.getTimerCount()).toBe(1);
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("settles from the optimistic mutation without awaiting the server", async () => {
    zeroMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: new Promise(() => undefined),
    });
    const { circleMute, cleanup } = createCircleMute({
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
    });

    await expect(circleMute.setMute({ preset: "one_hour" })).resolves.toBe(true);
    expect(zeroMock.setNotificationMute).toHaveBeenCalledWith({
      preset: "one_hour",
      teamSlug: "all-hands",
    });
    cleanup();
  });

  it("forwards a typed mute time to the mutation", async () => {
    const { circleMute, cleanup } = createCircleMute({
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
    });
    const until = Date.now() + 3 * 60 * 60 * 1000;

    await expect(circleMute.setMute({ preset: "custom", until })).resolves.toBe(true);
    expect(zeroMock.setNotificationMute).toHaveBeenCalledWith({
      preset: "custom",
      teamSlug: "all-hands",
      until,
    });
    cleanup();
  });

  it("reports only a server mutation failure", async () => {
    const serverError = { message: "Rejected", type: "zero" };
    zeroMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "error", error: serverError }),
    });
    const { circleMute, cleanup } = createCircleMute({
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
    });

    await circleMute.setMute({ preset: "eight_hours" });
    await Promise.resolve();

    expect(zeroMock.standardErrorHandler).toHaveBeenCalledOnce();
    expect(zeroMock.standardErrorHandler).toHaveBeenCalledWith(
      "Failed to update circle mute",
      serverError,
    );
    cleanup();
  });
});
