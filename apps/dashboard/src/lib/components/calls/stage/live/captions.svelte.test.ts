import type { CallListenerState, CallOffRecord } from "$lib/components/calls/types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { captionsPreference, StageCaptions } from "./captions.svelte";

interface CaptionsRoom {
  listener: CallListenerState | null;
  offRecord: CallOffRecord | null;
}

const cleanups = new Set<() => void>();

const makeCaptions = (room: CaptionsRoom, enabled = true) => {
  const onToggled = vi.fn();
  const holder: { captions?: StageCaptions } = {};
  const cleanup = $effect.root(() => {
    holder.captions = new StageCaptions({
      room: () => room,
      enabled: () => enabled,
      noun: () => "call",
      onToggled,
    });
  });

  cleanups.add(cleanup);
  flushSync();

  if (!holder.captions) throw new Error("Expected captions");

  return { captions: holder.captions, onToggled };
};

const press = (init: KeyboardEventInit, target: EventTarget = window) => {
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  flushSync();
};

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  captionsPreference.on = false;
  localStorage.clear();
  document.body.replaceChildren();
});

describe("StageCaptions", () => {
  it("toggles with C while the room is listening and remembers it on the device", () => {
    const { captions, onToggled } = makeCaptions({ listener: "listening", offRecord: null });

    press({ key: "c" });

    expect(captions.shown).toBe(true);
    expect(onToggled).toHaveBeenCalledWith(true);
    expect(localStorage.getItem("reintersect.call.captions")).toBe("on");

    press({ key: "C", shiftKey: true });
    press({ key: "c", metaKey: true });

    expect(captions.on).toBe(true);
  });

  it("ignores C typed into an editable target", () => {
    const { captions } = makeCaptions({ listener: "listening", offRecord: null });
    const input = document.createElement("input");

    document.body.append(input);
    press({ key: "c" }, input);

    expect(captions.on).toBe(false);
  });

  it("hides captions and refuses the toggle off the record or while not listening", () => {
    const room: CaptionsRoom = { listener: "listening", offRecord: null };
    const { captions, onToggled } = makeCaptions(room);

    captions.toggle();
    room.offRecord = { since: 1, byName: "Grace" };

    expect(captions.blocked).toBe("offRecord");
    expect(captions.shown).toBe(false);

    captions.toggle();
    room.offRecord = null;
    room.listener = "down";

    expect(captions.blocked).toBe("unheard");
    expect(captions.on).toBe(true);
    expect(onToggled).toHaveBeenCalledTimes(1);
  });

  it("offers nothing when the stage has no live layer", () => {
    const { captions, onToggled } = makeCaptions({ listener: "listening", offRecord: null }, false);

    press({ key: "c" });

    expect(captions.on).toBe(false);
    expect(onToggled).not.toHaveBeenCalled();
  });
});
