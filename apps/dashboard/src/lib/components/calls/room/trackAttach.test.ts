import type { Track } from "livekit-client";
import { describe, expect, it, vi } from "vitest";
import { attachTrack } from "./trackAttach";

const fakeTrack = () => ({ attach: vi.fn(), detach: vi.fn() }) as unknown as Track;

describe("attachTrack", () => {
  it("returns the same attachment for the same track", () => {
    const track = fakeTrack();

    expect(attachTrack(track)).toBe(attachTrack(track));
  });

  it("returns different attachments for different tracks", () => {
    expect(attachTrack(fakeTrack())).not.toBe(attachTrack(fakeTrack()));
  });

  it("attaches the track and detaches it on cleanup", () => {
    const track = fakeTrack();
    const element = {} as HTMLMediaElement;
    const cleanup = attachTrack(track)(element);

    expect(track.attach).toHaveBeenCalledWith(element);

    cleanup?.();

    expect(track.detach).toHaveBeenCalledWith(element);
  });
});
