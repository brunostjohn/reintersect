import type { Track } from "livekit-client";
import type { CallMoment } from "$lib/components/calls/types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TILE_NOTE_MS } from "$lib/components/calls/stage/live/tileNotes.svelte";
import { makeParticipant } from "$lib/components/calls/stories/fixtures";
import TileHost from "./ParticipantTile.test.svelte";

HTMLElement.prototype.animate = () => ({ cancel: vi.fn() }) as never;

const cleanups: (() => Promise<void>)[] = [];

const CALL_AGE_AT_MOUNT_MS = 50_000;

const NOTE: CallMoment = {
  id: "note-1",
  kind: "note",
  atMs: 59_000,
  seq: 1,
  participantIdentity: "member:grace",
  name: "Grace Hopper",
  text: "Note for Fabia: the pricing page needs the new tiers.",
  mentionedMemberId: "member-fabia",
};

const fakeTrack = { attach: () => undefined, detach: () => undefined } as unknown as Track;

const grace = makeParticipant({ identity: "member:grace", name: "Grace Hopper" });

const render = (participant = grace) => {
  const room = $state<{ moments: readonly CallMoment[]; timelineOriginMs: number | null }>({
    moments: [],
    timelineOriginMs: Date.now() - CALL_AGE_AT_MOUNT_MS,
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(TileHost, {
    target,
    props: { tile: { participant, pinned: false, onPin: () => undefined }, room },
  });
  flushSync();

  cleanups.push(async () => {
    await unmount(component);
    target.remove();
  });

  return { target, room };
};

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.useRealTimers();
});

describe("ParticipantTile", () => {
  it("dims an away participant's avatar as well as their video", () => {
    const awayUntilMs = Date.now() + 10 * 60_000;
    const avatar = render({ ...grace, awayUntilMs }).target;
    const video = render({ ...grace, awayUntilMs, cameraTrack: fakeTrack }).target;

    expect(avatar.querySelector("[data-join-content] .opacity-45")).not.toBeNull();
    expect(video.querySelector("video")?.classList.contains("opacity-45")).toBe(true);
  });

  it("leaves a present participant at full strength", () => {
    const { target } = render();

    expect(target.querySelector(".opacity-45")).toBeNull();
  });

  it("shows who a note was for on the speaker's tile for a moment", () => {
    vi.useFakeTimers();
    const { target, room } = render();

    room.moments = [NOTE];
    flushSync();

    expect(target.querySelector("[role='status']")?.textContent?.trim()).toBe(
      "Heard a note for Fabia",
    );

    vi.advanceTimersByTime(TILE_NOTE_MS);
    flushSync();

    expect(target.textContent).not.toContain("Heard a note for Fabia");
  });

  it("shows no note on another participant's tile", () => {
    const { target, room } = render(makeParticipant({ identity: "member:alan", name: "Alan" }));

    room.moments = [NOTE];
    flushSync();

    expect(target.textContent).not.toContain("Heard a note");
  });
});
