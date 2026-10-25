import type { Room } from "livekit-client";
import type {
  CallListenerState,
  CallLiveItem,
  CallMoment,
  CallTranscriptLine,
} from "$lib/components/calls/types";
import type { CallRoomEvent } from "./types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CallAway, MAX_AWAY_MS } from "./awayState.svelte";

const moment = (id: string, atMs: number): CallMoment => ({
  id,
  kind: "agreement",
  atMs,
  seq: 1,
  participantIdentity: "member:m2",
  name: "Grace",
  text: `Moment ${id}`,
  mentionedMemberId: null,
});

const item = (id: string, atMs: number): CallLiveItem => ({
  id,
  kind: "agreement",
  status: "open",
  text: `Item ${id}`,
  quote: `Quote ${id}`,
  seq: 1,
  atMs,
  speakerIdentity: "member:m2",
  speakerName: "Grace",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: 0,
});

interface SetupOptions {
  readonly identity?: string;
  readonly listener?: CallListenerState | null;
  readonly setAttributes?: () => Promise<void>;
  readonly mute?: () => Promise<void>;
}

const line = (seq: number, startMs: number): CallTranscriptLine => ({
  id: `segment-${seq}`,
  seq,
  participantIdentity: "member:m2",
  name: "Grace",
  startMs,
  endMs: startMs + 4000,
  text: `Line ${seq}`,
  final: true,
});

const setup = (options: SetupOptions = {}) => {
  const clock = { now: 100_000 };
  const events: CallRoomEvent[] = [];
  const setAttributes = vi.fn(options.setAttributes ?? (() => Promise.resolve()));
  const room = { localParticipant: { setAttributes } } as unknown as Room;
  const transcript: CallTranscriptLine[] = [];
  const live = {
    listener: options.listener === undefined ? "listening" : options.listener,
    moments: [moment("early", 50_000), moment("while", 130_000)],
    items: [item("early", 50_000), item("while", 130_000)],
    headline: { text: "on the pricing page now", atMs: 140_000 },
    transcript,
  };
  const mute = vi.fn(options.mute ?? (() => Promise.resolve()));
  const away = new CallAway({
    room: () => room,
    live,
    now: () => clock.now,
    selfIdentity: () => options.identity ?? "member:self",
    timelineOriginMs: () => 0,
    mute,
    onEvent: (event) => events.push(event),
  });

  return { away, clock, events, live, mute, setAttributes };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CallAway", () => {
  it("refuses a time in the past or more than four hours away", () => {
    const { away, mute, setAttributes } = setup();

    away.stepOut(99_000);
    away.stepOut(100_000 + MAX_AWAY_MS + 1);

    expect(away.away).toBeNull();
    expect(mute).not.toHaveBeenCalled();
    expect(setAttributes).not.toHaveBeenCalled();
  });

  it("comes back on its own when the time passes", async () => {
    const { away, clock, events } = setup();

    away.stepOut(400_000);
    clock.now = 400_000;
    await vi.advanceTimersByTimeAsync(300_000);

    expect(away.away).toBeNull();
    expect(away.returnedCatchUp?.lines.map(({ id }) => id)).toEqual(["while"]);
    expect(away.returnedCatchUp?.headline).toEqual({
      text: "on the pricing page now",
      atMs: 140_000,
    });
    expect(events).toEqual([
      { type: "steppedOut", minutes: 5 },
      { type: "returned", awaySeconds: 300 },
    ]);
  });

  it("measures the time away on the call timeline when the device clock runs fast", () => {
    const { away, clock, live } = setup();

    live.moments = [moment("early", 50_000)];
    live.items = [item("early", 50_000)];
    live.transcript = [line(1, 100_000)];
    clock.now = 220_000;
    away.stepOut(700_000);

    live.moments = [moment("early", 50_000), moment("while", 130_000)];
    live.items = [item("early", 50_000), item("while", 130_000)];
    live.transcript = [line(1, 100_000), line(2, 150_000)];
    clock.now = 280_000;
    away.comeBack();

    expect(away.returnedCatchUp?.lines.map(({ id }) => id)).toEqual(["while"]);
  });

  it("still steps out when muting the devices fails", async () => {
    const { away, setAttributes } = setup({ mute: () => Promise.reject(new Error("busy")) });

    away.stepOut(400_000);
    await vi.advanceTimersByTimeAsync(0);

    expect(away.away).toEqual({ untilMs: 400_000, sinceMs: 100_000 });
    expect(setAttributes).toHaveBeenCalledTimes(1);
  });

  it("keeps the first departure when the away time is extended", () => {
    const { away, clock } = setup();

    away.stepOut(400_000);
    clock.now = 200_000;
    away.stepOut(800_000);

    expect(away.away).toEqual({ untilMs: 800_000, sinceMs: 100_000 });
  });

  it("retries a rejected attribute write once and still steps out", async () => {
    const { away, setAttributes } = setup({
      setAttributes: () => Promise.reject(new Error("denied")),
    });

    away.stepOut(400_000);
    await vi.advanceTimersByTimeAsync(1000);

    expect(away.away).toEqual({ untilMs: 400_000, sinceMs: 100_000 });
    expect(setAttributes).toHaveBeenCalledTimes(2);
  });

  it("marks the time away unheard when the listener was down throughout", () => {
    const { away, clock } = setup({ listener: "down" });

    away.stepOut(400_000);
    away.noteListener();
    clock.now = 200_000;
    away.comeBack();

    expect(away.returnedCatchUp?.listened).toBe(false);
  });

  it("counts the time away heard once the listener comes up", () => {
    const { away, clock, live } = setup({ listener: "down" });

    away.stepOut(400_000);
    live.listener = "listening";
    away.noteListener();
    clock.now = 200_000;
    away.comeBack();

    expect(away.returnedCatchUp?.listened).toBe(true);
  });

  it("builds no catch-up for a guest or when the call is not heard", () => {
    const guest = setup({ identity: "guest:g1" });
    const unheard = setup({ listener: null });

    for (const { away } of [guest, unheard]) {
      away.stepOut(400_000);
      away.comeBack();
      expect(away.returnedCatchUp).toBeNull();
    }
  });

  it("forgets the away state without publishing when the room goes away", () => {
    const { away, setAttributes, events } = setup();

    away.stepOut(400_000);
    setAttributes.mockClear();
    away.reset();

    expect(away.away).toBeNull();
    expect(setAttributes).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: "steppedOut", minutes: 5 }]);
  });
});
